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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      ai_channel_configs: {
        Row: {
          branch_id: string
          channel: string
          config: NonNullable<Json>
          created_at: string
          id: string
          is_active: boolean
          phone_number: string | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          channel?: string
          config?: NonNullable<Json>
          created_at?: string
          id?: string
          is_active?: boolean
          phone_number?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          channel?: string
          config?: NonNullable<Json>
          created_at?: string
          id?: string
          is_active?: boolean
          phone_number?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_channel_configs_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_channel_configs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_conversations: {
        Row: {
          branch_id: string
          channel: string
          created_at: string
          customer_name: string | null
          customer_phone: string | null
          external_conversation_id: string
          handoff_reason: string | null
          id: string
          last_message_at: string
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          channel?: string
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          external_conversation_id: string
          handoff_reason?: string | null
          id?: string
          last_message_at?: string
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          channel?: string
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          external_conversation_id?: string
          handoff_reason?: string | null
          id?: string
          last_message_at?: string
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_conversations_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_conversations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_messages: {
        Row: {
          body: string | null
          conversation_id: string
          created_at: string
          direction: string
          id: string
          media_type: string | null
          payload: Json | null
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          conversation_id: string
          created_at?: string
          direction: string
          id?: string
          media_type?: string | null
          payload?: Json | null
          tenant_id: string
        }
        Update: {
          body?: string | null
          conversation_id?: string
          created_at?: string
          direction?: string
          id?: string
          media_type?: string | null
          payload?: Json | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_messages_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_order_drafts: {
        Row: {
          branch_id: string
          conversation_id: string | null
          created_at: string
          digital_order_id: string | null
          id: string
          items: NonNullable<Json>
          quote: NonNullable<Json>
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          conversation_id?: string | null
          created_at?: string
          digital_order_id?: string | null
          id?: string
          items?: NonNullable<Json>
          quote?: NonNullable<Json>
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          conversation_id?: string | null
          created_at?: string
          digital_order_id?: string | null
          id?: string
          items?: NonNullable<Json>
          quote?: NonNullable<Json>
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_order_drafts_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_order_drafts_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_order_drafts_digital_order_id_fkey"
            columns: ["digital_order_id"]
            isOneToOne: false
            referencedRelation: "digital_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_order_drafts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      app_sessions: {
        Row: {
          app_user_id: string
          created_at: string
          expires_at: string
          id: string
          last_seen_at: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          app_user_id: string
          created_at?: string
          expires_at: string
          id?: string
          last_seen_at?: string
          token_hash: string
        }
        Update: {
          app_user_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          last_seen_at?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_sessions_app_user_id_fkey"
            columns: ["app_user_id"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
        ]
      }
      app_users: {
        Row: {
          branch_id: string | null
          created_at: string
          employee_id: string | null
          failed_attempts: number
          full_name: string
          id: string
          locked_until: string | null
          password_hash: string
          status: string
          tenant_id: string
          updated_at: string
          username: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          created_at?: string
          employee_id?: string | null
          failed_attempts?: number
          full_name: string
          id?: string
          locked_until?: string | null
          password_hash: string
          status?: string
          tenant_id: string
          updated_at?: string
          username: string
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          employee_id?: string | null
          failed_attempts?: number
          full_name?: string
          id?: string
          locked_until?: string | null
          password_hash?: string
          status?: string
          tenant_id?: string
          updated_at?: string
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_users_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "app_users_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_logs: {
        Row: {
          branch_id: string
          created_at: string
          employee_id: string
          id: string
          tenant_id: string
          type: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          employee_id: string
          id?: string
          tenant_id: string
          type: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          employee_id?: string
          id?: string
          tenant_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_logs_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_logs_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_logs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          created_at: string
          entity: string
          entity_id: string | null
          id: string
          metadata: Json | null
          tenant_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity: string
          entity_id?: string | null
          id?: string
          metadata?: Json | null
          tenant_id?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity?: string
          entity_id?: string | null
          id?: string
          metadata?: Json | null
          tenant_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      branch_products: {
        Row: {
          branch_id: string
          created_at: string
          id: string
          is_available: boolean
          local_price: number | null
          product_id: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          id?: string
          is_available?: boolean
          local_price?: number | null
          product_id: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          id?: string
          is_available?: boolean
          local_price?: number | null
          product_id?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      branches: {
        Row: {
          address: string | null
          branch_type: string
          created_at: string
          id: string
          name: string
          phone: string | null
          status: Database["public"]["Enums"]["entity_status"]
          table_view_mode: string | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          branch_type?: string
          created_at?: string
          id?: string
          name: string
          phone?: string | null
          status?: Database["public"]["Enums"]["entity_status"]
          table_view_mode?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          branch_type?: string
          created_at?: string
          id?: string
          name?: string
          phone?: string | null
          status?: Database["public"]["Enums"]["entity_status"]
          table_view_mode?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "branches_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_movements: {
        Row: {
          amount: number
          created_at: string
          id: string
          reason: string | null
          session_id: string
          tenant_id: string
          type: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          reason?: string | null
          session_id: string
          tenant_id: string
          type: string
          user_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          reason?: string | null
          session_id?: string
          tenant_id?: string
          type?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cash_movements_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_movements_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_registers: {
        Row: {
          branch_id: string
          created_at: string
          id: string
          name: string
          status: Database["public"]["Enums"]["entity_status"]
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          id?: string
          name: string
          status?: Database["public"]["Enums"]["entity_status"]
          tenant_id: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          id?: string
          name?: string
          status?: Database["public"]["Enums"]["entity_status"]
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_registers_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_registers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_sessions: {
        Row: {
          branch_id: string
          closed_at: string | null
          closing_amount: number | null
          counted_card: number | null
          counted_cash: number | null
          counted_enzona: number
          counted_qr: number | null
          counted_transfer: number | null
          difference: number | null
          expected_amount: number | null
          id: string
          notes: string | null
          opened_at: string
          opening_amount: number
          register_id: string | null
          status: Database["public"]["Enums"]["cash_session_status"]
          tenant_id: string
          total_card: number
          total_cash: number
          total_enzona: number
          total_in: number
          total_out: number
          total_qr: number
          total_transfer: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          closed_at?: string | null
          closing_amount?: number | null
          counted_card?: number | null
          counted_cash?: number | null
          counted_enzona?: number
          counted_qr?: number | null
          counted_transfer?: number | null
          difference?: number | null
          expected_amount?: number | null
          id?: string
          notes?: string | null
          opened_at?: string
          opening_amount?: number
          register_id?: string | null
          status?: Database["public"]["Enums"]["cash_session_status"]
          tenant_id: string
          total_card?: number
          total_cash?: number
          total_enzona?: number
          total_in?: number
          total_out?: number
          total_qr?: number
          total_transfer?: number
          user_id: string
        }
        Update: {
          branch_id?: string
          closed_at?: string | null
          closing_amount?: number | null
          counted_card?: number | null
          counted_cash?: number | null
          counted_enzona?: number
          counted_qr?: number | null
          counted_transfer?: number | null
          difference?: number | null
          expected_amount?: number | null
          id?: string
          notes?: string | null
          opened_at?: string
          opening_amount?: number
          register_id?: string | null
          status?: Database["public"]["Enums"]["cash_session_status"]
          tenant_id?: string
          total_card?: number
          total_cash?: number
          total_enzona?: number
          total_in?: number
          total_out?: number
          total_qr?: number
          total_transfer?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_sessions_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_sessions_register_id_fkey"
            columns: ["register_id"]
            isOneToOne: false
            referencedRelation: "cash_registers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_sessions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          color: string | null
          created_at: string
          icon: string | null
          id: string
          name: string
          schedule_days: number[] | null
          schedule_enabled: boolean
          schedule_from: string | null
          schedule_until: string | null
          sort_order: number | null
          status: Database["public"]["Enums"]["entity_status"]
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          name: string
          schedule_days?: number[] | null
          schedule_enabled?: boolean
          schedule_from?: string | null
          schedule_until?: string | null
          sort_order?: number | null
          status?: Database["public"]["Enums"]["entity_status"]
          tenant_id: string
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          name?: string
          schedule_days?: number[] | null
          schedule_enabled?: boolean
          schedule_from?: string | null
          schedule_until?: string | null
          sort_order?: number | null
          status?: Database["public"]["Enums"]["entity_status"]
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          address: string | null
          created_at: string
          customer_type: string
          document_number: string | null
          email: string | null
          id: string
          loyalty_points: number
          name: string
          phone: string | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          created_at?: string
          customer_type?: string
          document_number?: string | null
          email?: string | null
          id?: string
          loyalty_points?: number
          name: string
          phone?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          created_at?: string
          customer_type?: string
          document_number?: string | null
          email?: string | null
          id?: string
          loyalty_points?: number
          name?: string
          phone?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_orders: {
        Row: {
          address: string
          assigned_at: string | null
          branch_id: string
          courier_id: string | null
          created_at: string
          customer_id: string | null
          customer_name: string | null
          customer_phone: string | null
          delivered_at: string | null
          delivery_fee: number
          id: string
          neighborhood: string | null
          notes: string | null
          sale_id: string | null
          status: Database["public"]["Enums"]["delivery_status"]
          tenant_id: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          address: string
          assigned_at?: string | null
          branch_id: string
          courier_id?: string | null
          created_at?: string
          customer_id?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          delivered_at?: string | null
          delivery_fee?: number
          id?: string
          neighborhood?: string | null
          notes?: string | null
          sale_id?: string | null
          status?: Database["public"]["Enums"]["delivery_status"]
          tenant_id: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          address?: string
          assigned_at?: string | null
          branch_id?: string
          courier_id?: string | null
          created_at?: string
          customer_id?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          delivered_at?: string | null
          delivery_fee?: number
          id?: string
          neighborhood?: string | null
          notes?: string | null
          sale_id?: string | null
          status?: Database["public"]["Enums"]["delivery_status"]
          tenant_id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      digital_order_items: {
        Row: {
          created_at: string
          digital_order_id: string
          discount: number
          external_product_id: string | null
          id: string
          line_total: number
          modifiers: NonNullable<Json>
          product_id: string | null
          product_name: string
          quantity: number
          raw_payload: Json | null
          tax_rate: number
          tenant_id: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          digital_order_id: string
          discount?: number
          external_product_id?: string | null
          id?: string
          line_total?: number
          modifiers?: NonNullable<Json>
          product_id?: string | null
          product_name: string
          quantity: number
          raw_payload?: Json | null
          tax_rate?: number
          tenant_id: string
          unit_price?: number
        }
        Update: {
          created_at?: string
          digital_order_id?: string
          discount?: number
          external_product_id?: string | null
          id?: string
          line_total?: number
          modifiers?: NonNullable<Json>
          product_id?: string | null
          product_name?: string
          quantity?: number
          raw_payload?: Json | null
          tax_rate?: number
          tenant_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "digital_order_items_digital_order_id_fkey"
            columns: ["digital_order_id"]
            isOneToOne: false
            referencedRelation: "digital_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "digital_order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "digital_order_items_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      digital_orders: {
        Row: {
          branch_id: string
          channel: Database["public"]["Enums"]["sales_channel"]
          created_at: string
          delivery_address: string | null
          external_order_number: string | null
          external_payload: Json | null
          external_status: string | null
          gross_total: number
          id: string
          net_total: number
          notes: string | null
          platform_commission: number
          rappi_order_id: string | null
          sale_id: string | null
          status: string
          tenant_id: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          channel?: Database["public"]["Enums"]["sales_channel"]
          created_at?: string
          delivery_address?: string | null
          external_order_number?: string | null
          external_payload?: Json | null
          external_status?: string | null
          gross_total?: number
          id?: string
          net_total?: number
          notes?: string | null
          platform_commission?: number
          rappi_order_id?: string | null
          sale_id?: string | null
          status?: string
          tenant_id: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          branch_id?: string
          channel?: Database["public"]["Enums"]["sales_channel"]
          created_at?: string
          delivery_address?: string | null
          external_order_number?: string | null
          external_payload?: Json | null
          external_status?: string | null
          gross_total?: number
          id?: string
          net_total?: number
          notes?: string | null
          platform_commission?: number
          rappi_order_id?: string | null
          sale_id?: string | null
          status?: string
          tenant_id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      discount_codes: {
        Row: {
          code: string
          created_at: string
          current_uses: number
          discount_type: string
          discount_value: number
          expires_at: string | null
          id: string
          is_active: boolean
          max_uses: number | null
          starts_at: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          current_uses?: number
          discount_type?: string
          discount_value: number
          expires_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number | null
          starts_at?: string
          tenant_id: string
        }
        Update: {
          code?: string
          created_at?: string
          current_uses?: number
          discount_type?: string
          discount_value?: number
          expires_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number | null
          starts_at?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "discount_codes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      employee_shifts: {
        Row: {
          branch_id: string
          check_in: string | null
          check_out: string | null
          created_at: string
          employee_id: string
          id: string
          scheduled_end: string
          scheduled_start: string
          status: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          check_in?: string | null
          check_out?: string | null
          created_at?: string
          employee_id: string
          id?: string
          scheduled_end: string
          scheduled_start: string
          status?: string
          tenant_id: string
        }
        Update: {
          branch_id?: string
          check_in?: string | null
          check_out?: string | null
          created_at?: string
          employee_id?: string
          id?: string
          scheduled_end?: string
          scheduled_start?: string
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_shifts_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_shifts_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_shifts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          branch_id: string | null
          created_at: string
          email: string | null
          full_name: string
          id: string
          phone: string | null
          pin: string | null
          role: Database["public"]["Enums"]["app_role"]
          status: Database["public"]["Enums"]["entity_status"]
          tenant_id: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          phone?: string | null
          pin?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          status?: Database["public"]["Enums"]["entity_status"]
          tenant_id: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          phone?: string | null
          pin?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          status?: Database["public"]["Enums"]["entity_status"]
          tenant_id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employees_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      enzona_configurations: {
        Row: {
          api_scope: string
          configured_by: string | null
          consumer_key_secret_id: string
          consumer_secret_secret_id: string
          created_at: string
          enabled: boolean
          environment: string
          merchant_uuid: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          api_scope: string
          configured_by?: string | null
          consumer_key_secret_id: string
          consumer_secret_secret_id: string
          created_at?: string
          enabled?: boolean
          environment?: string
          merchant_uuid: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          api_scope?: string
          configured_by?: string | null
          consumer_key_secret_id?: string
          consumer_secret_secret_id?: string
          created_at?: string
          enabled?: boolean
          environment?: string
          merchant_uuid?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "enzona_configurations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      enzona_inventory_reservations: {
        Row: {
          branch_id: string
          created_at: string
          id: string
          intent_id: string
          inventory_center_id: string
          product_id: string
          quantity: number
          released_at: string | null
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          id?: string
          intent_id: string
          inventory_center_id: string
          product_id: string
          quantity: number
          released_at?: string | null
          tenant_id: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          id?: string
          intent_id?: string
          inventory_center_id?: string
          product_id?: string
          quantity?: number
          released_at?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "enzona_inventory_reservations_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enzona_inventory_reservations_intent_id_fkey"
            columns: ["intent_id"]
            isOneToOne: false
            referencedRelation: "enzona_payment_intents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enzona_inventory_reservations_inventory_center_id_fkey"
            columns: ["inventory_center_id"]
            isOneToOne: false
            referencedRelation: "inventory_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enzona_inventory_reservations_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enzona_inventory_reservations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      enzona_payment_intents: {
        Row: {
          amount: number
          branch_id: string
          cancel_url: string
          cash_session_id: string | null
          checkout_client_mutation_id: string | null
          checkout_payload: NonNullable<Json>
          confirmation_url: string | null
          created_at: string
          currency: string
          expires_at: string
          id: string
          idempotency_key: string | null
          initiated_by: string | null
          merchant_op_id: string
          provider_response: NonNullable<Json>
          request_payload: NonNullable<Json>
          return_url: string
          sale_id: string | null
          status: string
          tenant_id: string
          transaction_uuid: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          branch_id: string
          cancel_url: string
          cash_session_id?: string | null
          checkout_client_mutation_id?: string | null
          checkout_payload?: NonNullable<Json>
          confirmation_url?: string | null
          created_at?: string
          currency?: string
          expires_at?: string
          id?: string
          idempotency_key?: string | null
          initiated_by?: string | null
          merchant_op_id: string
          provider_response?: NonNullable<Json>
          request_payload?: NonNullable<Json>
          return_url: string
          sale_id?: string | null
          status?: string
          tenant_id: string
          transaction_uuid?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          branch_id?: string
          cancel_url?: string
          cash_session_id?: string | null
          checkout_client_mutation_id?: string | null
          checkout_payload?: NonNullable<Json>
          confirmation_url?: string | null
          created_at?: string
          currency?: string
          expires_at?: string
          id?: string
          idempotency_key?: string | null
          initiated_by?: string | null
          merchant_op_id?: string
          provider_response?: NonNullable<Json>
          request_payload?: NonNullable<Json>
          return_url?: string
          sale_id?: string | null
          status?: string
          tenant_id?: string
          transaction_uuid?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "enzona_payment_intents_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enzona_payment_intents_cash_session_id_fkey"
            columns: ["cash_session_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enzona_payment_intents_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enzona_payment_intents_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      exchange_rates: {
        Row: {
          base_currency: string
          fetched_at: string
          id: string
          quote_currency: string
          rate: number
          raw_payload: NonNullable<Json>
          source: string
          source_date: string
          source_time: string | null
        }
        ComputedFields: never
        Insert: {
          base_currency?: string
          fetched_at?: string
          id?: string
          quote_currency: string
          rate: number
          raw_payload?: NonNullable<Json>
          source: string
          source_date: string
          source_time?: string | null
        }
        Update: {
          base_currency?: string
          fetched_at?: string
          id?: string
          quote_currency?: string
          rate?: number
          raw_payload?: NonNullable<Json>
          source?: string
          source_date?: string
          source_time?: string | null
        }
        Relationships: []
      }
      expense_categories: {
        Row: {
          created_at: string
          id: string
          name: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          tenant_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_categories_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          branch_id: string
          category_id: string | null
          created_at: string
          description: string | null
          expense_date: string
          id: string
          payment_method: string
          session_id: string | null
          tenant_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          branch_id: string
          category_id?: string | null
          created_at?: string
          description?: string | null
          expense_date?: string
          id?: string
          payment_method?: string
          session_id?: string | null
          tenant_id: string
          user_id?: string | null
        }
        Update: {
          amount?: number
          branch_id?: string
          category_id?: string | null
          created_at?: string
          description?: string | null
          expense_date?: string
          id?: string
          payment_method?: string
          session_id?: string | null
          tenant_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expenses_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_centers: {
        Row: {
          branch_id: string
          created_at: string
          id: string
          name: string
          status: Database["public"]["Enums"]["entity_status"]
          tenant_id: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          id?: string
          name: string
          status?: Database["public"]["Enums"]["entity_status"]
          tenant_id: string
          type?: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          id?: string
          name?: string
          status?: Database["public"]["Enums"]["entity_status"]
          tenant_id?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_centers_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_centers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_movements: {
        Row: {
          adjustment_category: string | null
          affects_business_results: boolean
          branch_id: string
          business_impact_amount: number
          created_at: string
          id: string
          inventory_center_id: string
          movement_type: Database["public"]["Enums"]["movement_type"]
          product_id: string
          quantity: number
          reason: string | null
          reference_id: string | null
          reference_type: string | null
          supplier_id: string | null
          tenant_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          adjustment_category?: string | null
          affects_business_results?: boolean
          branch_id: string
          business_impact_amount?: number
          created_at?: string
          id?: string
          inventory_center_id: string
          movement_type: Database["public"]["Enums"]["movement_type"]
          product_id: string
          quantity: number
          reason?: string | null
          reference_id?: string | null
          reference_type?: string | null
          supplier_id?: string | null
          tenant_id: string
          user_id?: string | null
        }
        Update: {
          adjustment_category?: string | null
          affects_business_results?: boolean
          branch_id?: string
          business_impact_amount?: number
          created_at?: string
          id?: string
          inventory_center_id?: string
          movement_type?: Database["public"]["Enums"]["movement_type"]
          product_id?: string
          quantity?: number
          reason?: string | null
          reference_id?: string | null
          reference_type?: string | null
          supplier_id?: string | null
          tenant_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movements_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_inventory_center_id_fkey"
            columns: ["inventory_center_id"]
            isOneToOne: false
            referencedRelation: "inventory_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_stocks: {
        Row: {
          branch_id: string
          id: string
          inventory_center_id: string
          product_id: string
          quantity: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          id?: string
          inventory_center_id: string
          product_id: string
          quantity?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          id?: string
          inventory_center_id?: string
          product_id?: string
          quantity?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_stocks_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_stocks_inventory_center_id_fkey"
            columns: ["inventory_center_id"]
            isOneToOne: false
            referencedRelation: "inventory_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_stocks_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_stocks_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_transfers: {
        Row: {
          created_at: string
          from_branch_id: string
          from_center_id: string
          id: string
          product_id: string
          quantity: number
          reason: string | null
          tenant_id: string
          to_branch_id: string
          to_center_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_branch_id: string
          from_center_id: string
          id?: string
          product_id: string
          quantity: number
          reason?: string | null
          tenant_id: string
          to_branch_id: string
          to_center_id: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          from_branch_id?: string
          from_center_id?: string
          id?: string
          product_id?: string
          quantity?: number
          reason?: string | null
          tenant_id?: string
          to_branch_id?: string
          to_center_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_transfers_from_branch_id_fkey"
            columns: ["from_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_transfers_from_center_id_fkey"
            columns: ["from_center_id"]
            isOneToOne: false
            referencedRelation: "inventory_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_transfers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_transfers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_transfers_to_branch_id_fkey"
            columns: ["to_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_transfers_to_center_id_fkey"
            columns: ["to_center_id"]
            isOneToOne: false
            referencedRelation: "inventory_centers"
            referencedColumns: ["id"]
          },
        ]
      }
      modifier_groups: {
        Row: {
          created_at: string
          id: string
          max_selections: number
          min_selections: number
          name: string
          product_id: string
          required: boolean
          sort_order: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          max_selections?: number
          min_selections?: number
          name: string
          product_id: string
          required?: boolean
          sort_order?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          max_selections?: number
          min_selections?: number
          name?: string
          product_id?: string
          required?: boolean
          sort_order?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "modifier_groups_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "modifier_groups_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      modifier_options: {
        Row: {
          created_at: string
          group_id: string
          id: string
          is_available: boolean
          name: string
          price_delta: number
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          is_available?: boolean
          name: string
          price_delta?: number
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          group_id?: string
          id?: string
          is_available?: boolean
          name?: string
          price_delta?: number
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "modifier_options_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "modifier_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      operation_log: {
        Row: {
          branch_id: string | null
          client_mutation_id: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          operation_type: string
          payload: Json | null
          status: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          client_mutation_id: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          operation_type: string
          payload?: Json | null
          status?: string
          tenant_id: string
        }
        Update: {
          branch_id?: string | null
          client_mutation_id?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          operation_type?: string
          payload?: Json | null
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "operation_log_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operation_log_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          created_at: string
          id: string
          method: Database["public"]["Enums"]["payment_method"]
          reference: string | null
          sale_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          method: Database["public"]["Enums"]["payment_method"]
          reference?: string | null
          sale_id: string
          tenant_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          method?: Database["public"]["Enums"]["payment_method"]
          reference?: string | null
          sale_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      product_channel_prices: {
        Row: {
          branch_id: string | null
          channel: Database["public"]["Enums"]["sales_channel"]
          created_at: string
          id: string
          price: number
          product_id: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          channel: Database["public"]["Enums"]["sales_channel"]
          created_at?: string
          id?: string
          price: number
          product_id: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          branch_id?: string | null
          channel?: Database["public"]["Enums"]["sales_channel"]
          created_at?: string
          id?: string
          price?: number
          product_id?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      product_complementaries: {
        Row: {
          complementary_id: string
          created_at: string
          id: string
          product_id: string
          sort_order: number
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          complementary_id: string
          created_at?: string
          id?: string
          product_id: string
          sort_order?: number
          tenant_id: string
        }
        Update: {
          complementary_id?: string
          created_at?: string
          id?: string
          product_id?: string
          sort_order?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_complementaries_complementary_id_fkey"
            columns: ["complementary_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_complementaries_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_complementaries_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      product_components: {
        Row: {
          component_product_id: string
          created_at: string
          id: string
          parent_product_id: string
          quantity: number
          tenant_id: string
          waste_pct: number | null
        }
        ComputedFields: never
        Insert: {
          component_product_id: string
          created_at?: string
          id?: string
          parent_product_id: string
          quantity: number
          tenant_id: string
          waste_pct?: number | null
        }
        Update: {
          component_product_id?: string
          created_at?: string
          id?: string
          parent_product_id?: string
          quantity?: number
          tenant_id?: string
          waste_pct?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "product_components_component_product_id_fkey"
            columns: ["component_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_components_parent_product_id_fkey"
            columns: ["parent_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_components_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      production_consumptions: {
        Row: {
          created_at: string
          id: string
          order_id: string
          product_id: string
          quantity: number
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          order_id: string
          product_id: string
          quantity: number
          tenant_id: string
        }
        Update: {
          created_at?: string
          id?: string
          order_id?: string
          product_id?: string
          quantity?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_consumptions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "production_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_consumptions_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_consumptions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      production_orders: {
        Row: {
          branch_id: string
          completed_at: string | null
          created_at: string
          id: string
          notes: string | null
          planned_quantity: number
          produced_quantity: number | null
          product_id: string
          status: Database["public"]["Enums"]["production_status"]
          tenant_id: string
          updated_at: string
          user_id: string | null
          waste_quantity: number | null
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          completed_at?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          planned_quantity: number
          produced_quantity?: number | null
          product_id: string
          status?: Database["public"]["Enums"]["production_status"]
          tenant_id: string
          updated_at?: string
          user_id?: string | null
          waste_quantity?: number | null
        }
        Update: {
          branch_id?: string
          completed_at?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          planned_quantity?: number
          produced_quantity?: number | null
          product_id?: string
          status?: Database["public"]["Enums"]["production_status"]
          tenant_id?: string
          updated_at?: string
          user_id?: string | null
          waste_quantity?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "production_orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_orders_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_orders_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          barcode: string | null
          category_id: string | null
          color: string | null
          cost: number
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          min_stock: number | null
          name: string
          price: number
          price_currency: string
          product_type: Database["public"]["Enums"]["product_type"]
          requires_detail: boolean | null
          sku: string | null
          sort_order: number
          station: string | null
          status: Database["public"]["Enums"]["entity_status"]
          tax_rate: number
          tenant_id: string
          unit_code: string | null
          unit_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          category_id?: string | null
          color?: string | null
          cost?: number
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          min_stock?: number | null
          name: string
          price?: number
          price_currency?: string
          product_type?: Database["public"]["Enums"]["product_type"]
          requires_detail?: boolean | null
          sku?: string | null
          sort_order?: number
          station?: string | null
          status?: Database["public"]["Enums"]["entity_status"]
          tax_rate?: number
          tenant_id: string
          unit_code?: string | null
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          barcode?: string | null
          category_id?: string | null
          color?: string | null
          cost?: number
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          min_stock?: number | null
          name?: string
          price?: number
          price_currency?: string
          product_type?: Database["public"]["Enums"]["product_type"]
          requires_detail?: boolean | null
          sku?: string | null
          sort_order?: number
          station?: string | null
          status?: Database["public"]["Enums"]["entity_status"]
          tax_rate?: number
          tenant_id?: string
          unit_code?: string | null
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          default_branch_id: string | null
          default_tenant_id: string | null
          email: string | null
          full_name: string | null
          id: string
          phone: string | null
          pin: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          default_branch_id?: string | null
          default_tenant_id?: string | null
          email?: string | null
          full_name?: string | null
          id: string
          phone?: string | null
          pin?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          default_branch_id?: string | null
          default_tenant_id?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          phone?: string | null
          pin?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_default_branch_id_fkey"
            columns: ["default_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_default_tenant_id_fkey"
            columns: ["default_tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      public_offer_visits: {
        Row: {
          branch_id: string
          created_at: string
          visit_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          visit_id: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          visit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "public_offer_visits_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_order_items: {
        Row: {
          cost_price: number
          created_at: string
          id: string
          line_total: number
          order_id: string
          product_id: string | null
          product_name: string
          quantity: number
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          cost_price?: number
          created_at?: string
          id?: string
          line_total?: number
          order_id: string
          product_id?: string | null
          product_name: string
          quantity: number
          tenant_id: string
        }
        Update: {
          cost_price?: number
          created_at?: string
          id?: string
          line_total?: number
          order_id?: string
          product_id?: string | null
          product_name?: string
          quantity?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_items_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          branch_id: string
          created_at: string
          id: string
          notes: string | null
          received_at: string | null
          status: string
          supplier_id: string | null
          tenant_id: string
          total: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          id?: string
          notes?: string | null
          received_at?: string | null
          status?: string
          supplier_id?: string | null
          tenant_id: string
          total?: number
          updated_at?: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          received_at?: string | null
          status?: string
          supplier_id?: string | null
          tenant_id?: string
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      qr_inventory_reservations: {
        Row: {
          branch_id: string
          created_at: string
          id: string
          inventory_center_id: string
          product_id: string
          quantity: number
          released_at: string | null
          table_order_item_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          id?: string
          inventory_center_id: string
          product_id: string
          quantity: number
          released_at?: string | null
          table_order_item_id: string
          tenant_id: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          id?: string
          inventory_center_id?: string
          product_id?: string
          quantity?: number
          released_at?: string | null
          table_order_item_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "qr_inventory_reservations_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qr_inventory_reservations_inventory_center_id_fkey"
            columns: ["inventory_center_id"]
            isOneToOne: false
            referencedRelation: "inventory_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qr_inventory_reservations_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qr_inventory_reservations_table_order_item_id_fkey"
            columns: ["table_order_item_id"]
            isOneToOne: false
            referencedRelation: "table_order_items"
            referencedColumns: ["id"]
          },
        ]
      }
      rappi_integrations: {
        Row: {
          auto_accept: boolean
          branch_id: string
          created_at: string
          id: string
          last_menu_sync_at: string | null
          prep_time_min: number
          status: string
          store_id: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_accept?: boolean
          branch_id: string
          created_at?: string
          id?: string
          last_menu_sync_at?: string | null
          prep_time_min?: number
          status?: string
          store_id: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          auto_accept?: boolean
          branch_id?: string
          created_at?: string
          id?: string
          last_menu_sync_at?: string | null
          prep_time_min?: number
          status?: string
          store_id?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      rappi_webhook_logs: {
        Row: {
          branch_id: string | null
          created_at: string
          error: string | null
          event_type: string | null
          id: string
          payload: Json | null
          rappi_order_id: string | null
          status: string
          store_id: string | null
          tenant_id: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          created_at?: string
          error?: string | null
          event_type?: string | null
          id?: string
          payload?: Json | null
          rappi_order_id?: string | null
          status?: string
          store_id?: string | null
          tenant_id?: string | null
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          error?: string | null
          event_type?: string | null
          id?: string
          payload?: Json | null
          rappi_order_id?: string | null
          status?: string
          store_id?: string | null
          tenant_id?: string | null
        }
        Relationships: []
      }
      sale_items: {
        Row: {
          created_at: string
          discount: number
          exchange_rate: number
          id: string
          line_total: number
          modifiers: NonNullable<Json>
          original_unit_price: number | null
          price_currency: string
          product_id: string
          product_name: string
          product_type: Database["public"]["Enums"]["product_type"]
          quantity: number
          sale_id: string
          tax_rate: number
          tenant_id: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          discount?: number
          exchange_rate?: number
          id?: string
          line_total: number
          modifiers?: NonNullable<Json>
          original_unit_price?: number | null
          price_currency?: string
          product_id: string
          product_name: string
          product_type: Database["public"]["Enums"]["product_type"]
          quantity: number
          sale_id: string
          tax_rate?: number
          tenant_id: string
          unit_price: number
        }
        Update: {
          created_at?: string
          discount?: number
          exchange_rate?: number
          id?: string
          line_total?: number
          modifiers?: NonNullable<Json>
          original_unit_price?: number | null
          price_currency?: string
          product_id?: string
          product_name?: string
          product_type?: Database["public"]["Enums"]["product_type"]
          quantity?: number
          sale_id?: string
          tax_rate?: number
          tenant_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_returns: {
        Row: {
          amount: number
          branch_id: string
          created_at: string
          evidence_url: string | null
          id: string
          items: Json | null
          original_sale_id: string
          reason: string | null
          refund_method: string | null
          status: string
          supervisor_user_id: string | null
          tenant_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          branch_id: string
          created_at?: string
          evidence_url?: string | null
          id?: string
          items?: Json | null
          original_sale_id: string
          reason?: string | null
          refund_method?: string | null
          status?: string
          supervisor_user_id?: string | null
          tenant_id: string
          user_id?: string | null
        }
        Update: {
          amount?: number
          branch_id?: string
          created_at?: string
          evidence_url?: string | null
          id?: string
          items?: Json | null
          original_sale_id?: string
          reason?: string | null
          refund_method?: string | null
          status?: string
          supervisor_user_id?: string | null
          tenant_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sale_returns_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_returns_original_sale_id_fkey"
            columns: ["original_sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_returns_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      sales: {
        Row: {
          branch_id: string
          channel: Database["public"]["Enums"]["sales_channel"]
          client_mutation_id: string | null
          coupon_code: string | null
          created_at: string
          currency: string
          customer_id: string | null
          discount_total: number
          exchange_rate: number
          exchange_rate_date: string | null
          exchange_rate_source: string | null
          id: string
          notes: string | null
          session_id: string | null
          status: Database["public"]["Enums"]["sale_status"]
          subtotal: number
          tax_total: number
          tenant_id: string
          ticket_number: number
          tip_amount: number
          total: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          channel?: Database["public"]["Enums"]["sales_channel"]
          client_mutation_id?: string | null
          coupon_code?: string | null
          created_at?: string
          currency?: string
          customer_id?: string | null
          discount_total?: number
          exchange_rate?: number
          exchange_rate_date?: string | null
          exchange_rate_source?: string | null
          id?: string
          notes?: string | null
          session_id?: string | null
          status?: Database["public"]["Enums"]["sale_status"]
          subtotal?: number
          tax_total?: number
          tenant_id: string
          ticket_number?: number
          tip_amount?: number
          total?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          branch_id?: string
          channel?: Database["public"]["Enums"]["sales_channel"]
          client_mutation_id?: string | null
          coupon_code?: string | null
          created_at?: string
          currency?: string
          customer_id?: string | null
          discount_total?: number
          exchange_rate?: number
          exchange_rate_date?: string | null
          exchange_rate_source?: string | null
          id?: string
          notes?: string | null
          session_id?: string | null
          status?: Database["public"]["Enums"]["sale_status"]
          subtotal?: number
          tax_total?: number
          tenant_id?: string
          ticket_number?: number
          tip_amount?: number
          total?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          contact_name: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          notes: string | null
          payment_terms: string | null
          phone: string | null
          status: Database["public"]["Enums"]["entity_status"]
          tax_id: string | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          contact_name?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          payment_terms?: string | null
          phone?: string | null
          status?: Database["public"]["Enums"]["entity_status"]
          tax_id?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          contact_name?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          payment_terms?: string | null
          phone?: string | null
          status?: Database["public"]["Enums"]["entity_status"]
          tax_id?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "suppliers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      table_order_items: {
        Row: {
          created_at: string
          discount: number
          dispatched_at: string | null
          dispatched_by: string | null
          id: string
          line_total: number
          modifiers: NonNullable<Json>
          notes: string | null
          order_id: string
          product_id: string
          product_name: string
          product_type: Database["public"]["Enums"]["product_type"]
          quantity: number
          ready_at: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["table_item_status"]
          tax_rate: number
          tenant_id: string
          unit_price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          discount?: number
          dispatched_at?: string | null
          dispatched_by?: string | null
          id?: string
          line_total?: number
          modifiers?: NonNullable<Json>
          notes?: string | null
          order_id: string
          product_id: string
          product_name: string
          product_type: Database["public"]["Enums"]["product_type"]
          quantity?: number
          ready_at?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["table_item_status"]
          tax_rate?: number
          tenant_id: string
          unit_price?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          discount?: number
          dispatched_at?: string | null
          dispatched_by?: string | null
          id?: string
          line_total?: number
          modifiers?: NonNullable<Json>
          notes?: string | null
          order_id?: string
          product_id?: string
          product_name?: string
          product_type?: Database["public"]["Enums"]["product_type"]
          quantity?: number
          ready_at?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["table_item_status"]
          tax_rate?: number
          tenant_id?: string
          unit_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "table_order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "table_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      table_orders: {
        Row: {
          bill_requested_at: string | null
          branch_id: string
          closed_at: string | null
          created_at: string
          guests: number | null
          id: string
          kitchen_sent_at: string | null
          notes: string | null
          opened_at: string
          sale_id: string | null
          sent_at: string | null
          status: Database["public"]["Enums"]["table_order_status"]
          subtotal: number
          table_id: string
          tax_total: number
          tenant_id: string
          total: number
          updated_at: string
          waiter_id: string | null
        }
        ComputedFields: never
        Insert: {
          bill_requested_at?: string | null
          branch_id: string
          closed_at?: string | null
          created_at?: string
          guests?: number | null
          id?: string
          kitchen_sent_at?: string | null
          notes?: string | null
          opened_at?: string
          sale_id?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["table_order_status"]
          subtotal?: number
          table_id: string
          tax_total?: number
          tenant_id: string
          total?: number
          updated_at?: string
          waiter_id?: string | null
        }
        Update: {
          bill_requested_at?: string | null
          branch_id?: string
          closed_at?: string | null
          created_at?: string
          guests?: number | null
          id?: string
          kitchen_sent_at?: string | null
          notes?: string | null
          opened_at?: string
          sale_id?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["table_order_status"]
          subtotal?: number
          table_id?: string
          tax_total?: number
          tenant_id?: string
          total?: number
          updated_at?: string
          waiter_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "table_orders_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "tables"
            referencedColumns: ["id"]
          },
        ]
      }
      tables: {
        Row: {
          assigned_waiter_id: string | null
          branch_id: string
          capacity: number | null
          created_at: string
          id: string
          name: string
          qr_token: string
          sort_order: number | null
          status: Database["public"]["Enums"]["table_status"]
          tenant_id: string
          updated_at: string
          x_pos: number | null
          y_pos: number | null
        }
        ComputedFields: never
        Insert: {
          assigned_waiter_id?: string | null
          branch_id: string
          capacity?: number | null
          created_at?: string
          id?: string
          name: string
          qr_token?: string
          sort_order?: number | null
          status?: Database["public"]["Enums"]["table_status"]
          tenant_id: string
          updated_at?: string
          x_pos?: number | null
          y_pos?: number | null
        }
        Update: {
          assigned_waiter_id?: string | null
          branch_id?: string
          capacity?: number | null
          created_at?: string
          id?: string
          name?: string
          qr_token?: string
          sort_order?: number | null
          status?: Database["public"]["Enums"]["table_status"]
          tenant_id?: string
          updated_at?: string
          x_pos?: number | null
          y_pos?: number | null
        }
        Relationships: []
      }
      tenants: {
        Row: {
          active_channels: Database["public"]["Enums"]["sales_channel"][] | null
          allow_negative_stock: boolean
          created_at: string
          currency: string
          dev_mode: boolean
          domain: string | null
          id: string
          logo_url: string | null
          name: string
          points_per_thousand: number
          primary_color: string | null
          receipt_config: NonNullable<Json>
          return_supervisor_threshold: number
          slug: string | null
          status: Database["public"]["Enums"]["entity_status"]
          tax_rate: number
          theme_kind: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active_channels?:
            | Database["public"]["Enums"]["sales_channel"][]
            | null
          allow_negative_stock?: boolean
          created_at?: string
          currency?: string
          dev_mode?: boolean
          domain?: string | null
          id?: string
          logo_url?: string | null
          name: string
          points_per_thousand?: number
          primary_color?: string | null
          receipt_config?: NonNullable<Json>
          return_supervisor_threshold?: number
          slug?: string | null
          status?: Database["public"]["Enums"]["entity_status"]
          tax_rate?: number
          theme_kind?: string | null
          updated_at?: string
        }
        Update: {
          active_channels?:
            | Database["public"]["Enums"]["sales_channel"][]
            | null
          allow_negative_stock?: boolean
          created_at?: string
          currency?: string
          dev_mode?: boolean
          domain?: string | null
          id?: string
          logo_url?: string | null
          name?: string
          points_per_thousand?: number
          primary_color?: string | null
          receipt_config?: NonNullable<Json>
          return_supervisor_threshold?: number
          slug?: string | null
          status?: Database["public"]["Enums"]["entity_status"]
          tax_rate?: number
          theme_kind?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      units: {
        Row: {
          category: string
          code: string
          created_at: string
          id: string
          name: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          code: string
          created_at?: string
          id?: string
          name: string
          tenant_id: string
        }
        Update: {
          category?: string
          code?: string
          created_at?: string
          id?: string
          name?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "units_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          branch_id: string | null
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          tenant_id: string
          user_id: string
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_roles_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      wa_quick_replies: {
        Row: {
          body: string
          branch_id: string | null
          created_at: string
          id: string
          sort_order: number
          tenant_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          branch_id?: string | null
          created_at?: string
          id?: string
          sort_order?: number
          tenant_id: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          branch_id?: string | null
          created_at?: string
          id?: string
          sort_order?: number
          tenant_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "wa_quick_replies_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wa_quick_replies_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      waiter_calls: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          attended_at: string | null
          attended_by: string | null
          branch_id: string
          created_at: string
          id: string
          is_bill_request: boolean
          status: string
          table_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          attended_at?: string | null
          attended_by?: string | null
          branch_id: string
          created_at?: string
          id?: string
          is_bill_request?: boolean
          status?: string
          table_id: string
          tenant_id: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          attended_at?: string | null
          attended_by?: string | null
          branch_id?: string
          created_at?: string
          id?: string
          is_bill_request?: boolean
          status?: string
          table_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "waiter_calls_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waiter_calls_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "tables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waiter_calls_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_cash_movement: {
        Args: {
          _amount: number
          _reason?: string
          _session_id: string
          _type: string
        }
        Returns: {
          amount: number
          created_at: string
          id: string
          reason: string | null
          session_id: string
          tenant_id: string
          type: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "cash_movements"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      ai_create_digital_order: {
        Args: {
          _branch_id: string
          _conversation_id: string
          _customer_name?: string
          _customer_phone?: string
          _delivery_address?: string
          _items: Json
          _notes?: string
          _tenant_id: string
        }
        Returns: string
      }
      ai_handoff_to_human: {
        Args: { _conversation_id: string; _reason?: string }
        Returns: string
      }
      ai_quote_order: {
        Args: {
          _branch_id: string
          _channel?: Database["public"]["Enums"]["sales_channel"]
          _items: Json
          _tenant_id: string
        }
        Returns: Json
      }
      ai_search_catalog: {
        Args: {
          _branch_id: string
          _limit?: number
          _query: string
          _tenant_id: string
        }
        Returns: {
          barcode: string
          name: string
          price: number
          product_id: string
          sku: string
          tax_rate: number
        }[]
      }
      apply_inventory_movement:
        | {
            Args: {
              _branch_id: string
              _movement_type: Database["public"]["Enums"]["movement_type"]
              _product_id: string
              _quantity: number
              _reason: string
              _reference_id: string
              _reference_type: string
              _tenant_id: string
              _user_id: string
            }
            Returns: string
          }
        | {
            Args: {
              _branch_id: string
              _inventory_center_id?: string
              _movement_type: Database["public"]["Enums"]["movement_type"]
              _product_id: string
              _quantity: number
              _reason: string
              _reference_id: string
              _reference_type: string
              _tenant_id: string
              _user_id: string
            }
            Returns: string
          }
      apply_inventory_purchase: {
        Args: {
          _branch_id: string
          _inventory_center_id: string
          _product_id: string
          _quantity: number
          _reason: string
          _supplier_id?: string
          _tenant_id: string
          _user_id: string
        }
        Returns: string
      }
      bootstrap_first_tenant: {
        Args: {
          _branch_name?: string
          _name: string
          _slug?: string
          _tax_rate?: number
        }
        Returns: {
          branch_id: string
          tenant_id: string
        }[]
      }
      cancel_table_bill_request: {
        Args: { _order_id: string }
        Returns: undefined
      }
      checkout_sale: {
        Args: {
          _branch_id: string
          _channel?: Database["public"]["Enums"]["sales_channel"]
          _client_mutation_id?: string
          _coupon_code?: string
          _customer_id?: string
          _discount_total?: number
          _items: Json
          _notes?: string
          _payments: Json
          _tenant_id: string
          _tip_amount?: number
        }
        Returns: string
      }
      checkout_table_order: {
        Args: {
          _client_mutation_id?: string
          _coupon_code?: string
          _discount_total?: number
          _order_id: string
          _payments: Json
          _tip_amount?: number
        }
        Returns: string
      }
      close_cash_session: {
        Args: {
          _counted_amount: number
          _counted_card?: number
          _counted_qr?: number
          _counted_transfer?: number
          _notes?: string
          _session_id: string
        }
        Returns: {
          branch_id: string
          closed_at: string | null
          closing_amount: number | null
          counted_card: number | null
          counted_cash: number | null
          counted_enzona: number
          counted_qr: number | null
          counted_transfer: number | null
          difference: number | null
          expected_amount: number | null
          id: string
          notes: string | null
          opened_at: string
          opening_amount: number
          register_id: string | null
          status: Database["public"]["Enums"]["cash_session_status"]
          tenant_id: string
          total_card: number
          total_cash: number
          total_enzona: number
          total_in: number
          total_out: number
          total_qr: number
          total_transfer: number
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "cash_sessions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      close_cash_session_v2: {
        Args: {
          _counted_amount: number
          _counted_card?: number
          _counted_enzona?: number
          _counted_qr?: number
          _counted_transfer?: number
          _notes?: string
          _session_id: string
        }
        Returns: {
          branch_id: string
          closed_at: string | null
          closing_amount: number | null
          counted_card: number | null
          counted_cash: number | null
          counted_enzona: number
          counted_qr: number | null
          counted_transfer: number | null
          difference: number | null
          expected_amount: number | null
          id: string
          notes: string | null
          opened_at: string
          opening_amount: number
          register_id: string | null
          status: Database["public"]["Enums"]["cash_session_status"]
          tenant_id: string
          total_card: number
          total_cash: number
          total_enzona: number
          total_in: number
          total_out: number
          total_qr: number
          total_transfer: number
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "cash_sessions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      complete_production_order: {
        Args: { _order_id: string; _produced: number; _waste?: number }
        Returns: {
          branch_id: string
          completed_at: string | null
          created_at: string
          id: string
          notes: string | null
          planned_quantity: number
          produced_quantity: number | null
          product_id: string
          status: Database["public"]["Enums"]["production_status"]
          tenant_id: string
          updated_at: string
          user_id: string | null
          waste_quantity: number | null
        }
        SetofOptions: {
          from: "*"
          to: "production_orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      confirm_digital_order: { Args: { _order_id: string }; Returns: string }
      create_qr_order:
        | {
            Args: {
              _branch_id: string
              _customer_name?: string
              _items: Json
              _notes?: string
              _table_id?: string
            }
            Returns: string
          }
        | {
            Args: {
              _branch_id: string
              _client_mutation_id: string
              _customer_name: string
              _items: Json
              _notes: string
              _table_id: string
            }
            Returns: string
          }
      current_app_user_id: { Args: Record<PropertyKey, never>; Returns: string }
      delete_email: {
        Args: { message_id: number; queue_name: string }
        Returns: boolean
      }
      dispatch_table_item: {
        Args: { _item_id: string }
        Returns: {
          created_at: string
          discount: number
          dispatched_at: string | null
          dispatched_by: string | null
          id: string
          line_total: number
          modifiers: NonNullable<Json>
          notes: string | null
          order_id: string
          product_id: string
          product_name: string
          product_type: Database["public"]["Enums"]["product_type"]
          quantity: number
          ready_at: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["table_item_status"]
          tax_rate: number
          tenant_id: string
          unit_price: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "table_order_items"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      enqueue_email: {
        Args: { payload: Json; queue_name: string }
        Returns: number
      }
      finalize_enzona_payment_sale: {
        Args: { _intent_id: string }
        Returns: string
      }
      get_branch_menu: { Args: { _branch_id: string }; Returns: Json }
      get_branch_menu_legacy: { Args: { _branch_id: string }; Returns: Json }
      get_enzona_credentials: {
        Args: { _tenant_id: string }
        Returns: {
          api_scope: string
          consumer_key: string
          consumer_secret: string
          enabled: boolean
          environment: string
          merchant_uuid: string
        }[]
      }
      get_public_branch_catalog: { Args: { _branch_id: string }; Returns: Json }
      get_public_branch_catalog_legacy: {
        Args: { _branch_id: string }
        Returns: Json
      }
      get_public_offer_visit_stats: {
        Args: { _branch_id: string }
        Returns: Json
      }
      get_public_offer_visit_stats_for_period: {
        Args: { _branch_id: string; _from: string; _to: string }
        Returns: Json
      }
      get_sales_user_names: {
        Args: { _branch_ids: string[]; _tenant_id: string; _user_ids: string[] }
        Returns: {
          full_name: string
          user_id: string
        }[]
      }
      get_transferable_inventory_stock: {
        Args: { _center_id: string; _product_id: string; _tenant_id: string }
        Returns: number
      }
      has_any_role: {
        Args: {
          _roles: Database["public"]["Enums"]["app_role"][]
          _tenant_id: string
          _user_id: string
        }
        Returns: boolean
      }
      has_branch_access: {
        Args: { _branch_id: string; _tenant_id: string; _user_id: string }
        Returns: boolean
      }
      has_branch_role: {
        Args: {
          _branch_id: string
          _roles: Database["public"]["Enums"]["app_role"][]
          _tenant_id: string
          _user_id: string
        }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _tenant_id: string
          _user_id: string
        }
        Returns: boolean
      }
      is_bootstrap_available: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_tenant_member: {
        Args: { _tenant_id: string; _user_id: string }
        Returns: boolean
      }
      list_tenant_users: {
        Args: { _tenant_id: string }
        Returns: {
          email: string
          full_name: string
          id: string
        }[]
      }
      mark_table_item_ready: {
        Args: { _item_id: string }
        Returns: {
          created_at: string
          discount: number
          dispatched_at: string | null
          dispatched_by: string | null
          id: string
          line_total: number
          modifiers: NonNullable<Json>
          notes: string | null
          order_id: string
          product_id: string
          product_name: string
          product_type: Database["public"]["Enums"]["product_type"]
          quantity: number
          ready_at: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["table_item_status"]
          tax_rate: number
          tenant_id: string
          unit_price: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "table_order_items"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      mark_table_order_ready: { Args: { _order_id: string }; Returns: number }
      move_to_dlq: {
        Args: {
          dlq_name: string
          message_id: number
          payload: Json
          source_queue: string
        }
        Returns: number
      }
      open_cash_session: {
        Args: {
          _branch_id: string
          _opening_amount?: number
          _register_id?: string
          _tenant_id: string
        }
        Returns: {
          branch_id: string
          closed_at: string | null
          closing_amount: number | null
          counted_card: number | null
          counted_cash: number | null
          counted_enzona: number
          counted_qr: number | null
          counted_transfer: number | null
          difference: number | null
          expected_amount: number | null
          id: string
          notes: string | null
          opened_at: string
          opening_amount: number
          register_id: string | null
          status: Database["public"]["Enums"]["cash_session_status"]
          tenant_id: string
          total_card: number
          total_cash: number
          total_enzona: number
          total_in: number
          total_out: number
          total_qr: number
          total_transfer: number
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "cash_sessions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      open_table_order: { Args: { _table_id: string }; Returns: string }
      process_sale_return: {
        Args: {
          _evidence_url?: string
          _items: Json
          _reason?: string
          _refund_method?: string
          _sale_id: string
          _supervisor_pin?: string
        }
        Returns: string
      }
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      recalc_table_order: { Args: { _order_id: string }; Returns: undefined }
      record_public_offer_visit: {
        Args: { _branch_id: string; _visit_id: string }
        Returns: undefined
      }
      register_delivery_order: {
        Args: {
          _address: string
          _branch_id: string
          _customer_id?: string
          _customer_name: string
          _customer_phone: string
          _delivery_fee?: number
          _items: Json
          _neighborhood: string
          _notes?: string
          _tenant_id: string
        }
        Returns: string
      }
      register_delivery_payment: {
        Args: {
          _amount: number
          _method: Database["public"]["Enums"]["payment_method"]
          _order_id: string
          _reference?: string
        }
        Returns: string
      }
      register_digital_order: {
        Args: {
          _branch_id: string
          _channel: Database["public"]["Enums"]["sales_channel"]
          _commission?: number
          _external_no: string
          _items: Json
          _notes?: string
          _tenant_id: string
        }
        Returns: string
      }
      request_table_bill: {
        Args: { _branch_id: string; _qr_token: string; _table_id: string }
        Returns: string
      }
      request_waiter_call: {
        Args: { _branch_id: string; _qr_token: string; _table_id: string }
        Returns: string
      }
      reserve_enzona_inventory: {
        Args: { _intent_id: string }
        Returns: undefined
      }
      reserve_qr_table_item_inventory: {
        Args: {
          _branch_id: string
          _item_id: string
          _product_id: string
          _quantity: number
          _tenant_id: string
        }
        Returns: undefined
      }
      send_table_order_to_cashier: {
        Args: { _order_id: string }
        Returns: {
          bill_requested_at: string | null
          branch_id: string
          closed_at: string | null
          created_at: string
          guests: number | null
          id: string
          kitchen_sent_at: string | null
          notes: string | null
          opened_at: string
          sale_id: string | null
          sent_at: string | null
          status: Database["public"]["Enums"]["table_order_status"]
          subtotal: number
          table_id: string
          tax_total: number
          tenant_id: string
          total: number
          updated_at: string
          waiter_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "table_orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      send_table_order_to_kitchen: {
        Args: { _order_id: string }
        Returns: number
      }
      set_enzona_configuration: {
        Args: {
          _api_scope: string
          _configured_by: string
          _consumer_key_secret_id: string
          _consumer_secret_secret_id: string
          _environment: string
          _merchant_uuid: string
          _tenant_id: string
        }
        Returns: undefined
      }
      set_enzona_enabled: {
        Args: { _enabled: boolean; _tenant_id: string }
        Returns: undefined
      }
      set_inventory_stock_count: {
        Args: {
          _adjustment_category?: string
          _branch_id: string
          _counted_quantity: number
          _inventory_center_id: string
          _product_id: string
          _reason: string
          _tenant_id: string
          _user_id: string
        }
        Returns: {
          counted_quantity: number
          difference: number
          movement_id: string
          previous_quantity: number
        }[]
      }
      start_preparing_table_item: {
        Args: { _item_id: string }
        Returns: {
          created_at: string
          discount: number
          dispatched_at: string | null
          dispatched_by: string | null
          id: string
          line_total: number
          modifiers: NonNullable<Json>
          notes: string | null
          order_id: string
          product_id: string
          product_name: string
          product_type: Database["public"]["Enums"]["product_type"]
          quantity: number
          ready_at: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["table_item_status"]
          tax_rate: number
          tenant_id: string
          unit_price: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "table_order_items"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      transfer_inventory: {
        Args: {
          _branch_id: string
          _from_center_id: string
          _product_id: string
          _quantity: number
          _reason?: string
          _tenant_id: string
          _to_center_id: string
        }
        Returns: string
      }
      transfer_inventory_between_branches: {
        Args: {
          _from_branch_id: string
          _from_center_id: string
          _product_id: string
          _quantity: number
          _reason?: string
          _tenant_id: string
          _to_branch_id: string
          _to_center_id: string
        }
        Returns: string
      }
      transform_public_offer_product: {
        Args: { _product: Json }
        Returns: Json
      }
      undispatch_table_item: {
        Args: { _item_id: string }
        Returns: {
          created_at: string
          discount: number
          dispatched_at: string | null
          dispatched_by: string | null
          id: string
          line_total: number
          modifiers: NonNullable<Json>
          notes: string | null
          order_id: string
          product_id: string
          product_name: string
          product_type: Database["public"]["Enums"]["product_type"]
          quantity: number
          ready_at: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["table_item_status"]
          tax_rate: number
          tenant_id: string
          unit_price: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "table_order_items"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_delivery_status: {
        Args: {
          _courier_id?: string
          _order_id: string
          _status: Database["public"]["Enums"]["delivery_status"]
        }
        Returns: {
          address: string
          assigned_at: string | null
          branch_id: string
          courier_id: string | null
          created_at: string
          customer_id: string | null
          customer_name: string | null
          customer_phone: string | null
          delivered_at: string | null
          delivery_fee: number
          id: string
          neighborhood: string | null
          notes: string | null
          sale_id: string | null
          status: Database["public"]["Enums"]["delivery_status"]
          tenant_id: string
          updated_at: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "delivery_orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      upsert_table_order_items: {
        Args: {
          _branch_id: string
          _client_mutation_id?: string
          _items: Json
          _table_id: string
          _tenant_id: string
          _waiter_id: string
        }
        Returns: string
      }
      vault_create_secret_proxy: {
        Args: { _name: string; _secret: string }
        Returns: string
      }
      verify_enzona_reconcile_token: {
        Args: { _token: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role:
        | "owner"
        | "admin"
        | "manager"
        | "cashier"
        | "kitchen"
        | "inventory"
        | "staff"
        | "waiter"
        | "super_admin"
        | "courier"
      cash_session_status: "open" | "closed"
      delivery_status:
        | "received"
        | "preparing"
        | "ready"
        | "assigned"
        | "on_way"
        | "delivered"
        | "cancelled"
      entity_status: "active" | "inactive"
      movement_type:
        | "purchase"
        | "sale"
        | "production"
        | "waste"
        | "adjustment"
        | "transfer"
        | "return"
        | "consumption"
      payment_method: "cash" | "card" | "transfer" | "qr" | "enzona"
      product_type:
        | "simple"
        | "composite"
        | "production"
        | "combo"
        | "ingredient"
        | "modifier"
      production_status: "draft" | "in_progress" | "completed" | "cancelled"
      sale_status: "completed" | "cancelled" | "refunded" | "partially_refunded"
      sales_channel:
        | "pos"
        | "rappi"
        | "delivery"
        | "tables"
        | "didi"
        | "uber"
        | "whatsapp"
        | "qr"
      table_item_status:
        | "pending"
        | "preparing"
        | "ready"
        | "dispatched"
        | "cancelled"
      table_order_status: "open" | "sent_to_cashier" | "closed" | "cancelled"
      table_status: "available" | "occupied" | "reserved" | "inactive"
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
      app_role: [
        "owner",
        "admin",
        "manager",
        "cashier",
        "kitchen",
        "inventory",
        "staff",
        "waiter",
        "super_admin",
        "courier",
      ],
      cash_session_status: ["open", "closed"],
      delivery_status: [
        "received",
        "preparing",
        "ready",
        "assigned",
        "on_way",
        "delivered",
        "cancelled",
      ],
      entity_status: ["active", "inactive"],
      movement_type: [
        "purchase",
        "sale",
        "production",
        "waste",
        "adjustment",
        "transfer",
        "return",
        "consumption",
      ],
      payment_method: ["cash", "card", "transfer", "qr", "enzona"],
      product_type: [
        "simple",
        "composite",
        "production",
        "combo",
        "ingredient",
        "modifier",
      ],
      production_status: ["draft", "in_progress", "completed", "cancelled"],
      sale_status: ["completed", "cancelled", "refunded", "partially_refunded"],
      sales_channel: [
        "pos",
        "rappi",
        "delivery",
        "tables",
        "didi",
        "uber",
        "whatsapp",
        "qr",
      ],
      table_item_status: [
        "pending",
        "preparing",
        "ready",
        "dispatched",
        "cancelled",
      ],
      table_order_status: ["open", "sent_to_cashier", "closed", "cancelled"],
      table_status: ["available", "occupied", "reserved", "inactive"],
    },
  },
} as const
