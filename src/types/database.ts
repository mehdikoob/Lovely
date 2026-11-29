// Généré depuis le schéma Supabase (projet fvpuoyckiozzhraoqpgd).
// Ne pas éditer à la main : régénérer avec `npm run db:types`.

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
      adjustments: {
        Row: {
          amount_cents: number
          amount_ht_cents: number | null
          amount_vat_cents: number | null
          author_id: string | null
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["adjustment_kind"]
          payment_method_id: string | null
          reason: string
          sales_day_id: string
          updated_at: string
          vat_rate_bp: number
        }
        Insert: {
          amount_cents: number
          amount_ht_cents?: number | null
          amount_vat_cents?: number | null
          author_id?: string | null
          created_at?: string
          id?: string
          kind: Database["public"]["Enums"]["adjustment_kind"]
          payment_method_id?: string | null
          reason: string
          sales_day_id: string
          updated_at?: string
          vat_rate_bp?: number
        }
        Update: {
          amount_cents?: number
          amount_ht_cents?: number | null
          amount_vat_cents?: number | null
          author_id?: string | null
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["adjustment_kind"]
          payment_method_id?: string | null
          reason?: string
          sales_day_id?: string
          updated_at?: string
          vat_rate_bp?: number
        }
        Relationships: [
          {
            foreignKeyName: "adjustments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "adjustments_payment_method_id_fkey"
            columns: ["payment_method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "adjustments_sales_day_id_fkey"
            columns: ["sales_day_id"]
            isOneToOne: false
            referencedRelation: "sales_days"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "adjustments_sales_day_id_fkey"
            columns: ["sales_day_id"]
            isOneToOne: false
            referencedRelation: "v_day_summary"
            referencedColumns: ["sales_day_id"]
          },
        ]
      }
      categories: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          picker_row: number
          sort_order: number
          updated_at: string
          vat_delivery_id: string | null
          vat_dine_in_id: string | null
          vat_takeaway_id: string | null
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          picker_row?: number
          sort_order?: number
          updated_at?: string
          vat_delivery_id?: string | null
          vat_dine_in_id?: string | null
          vat_takeaway_id?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          picker_row?: number
          sort_order?: number
          updated_at?: string
          vat_delivery_id?: string | null
          vat_dine_in_id?: string | null
          vat_takeaway_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "categories_vat_delivery_id_fkey"
            columns: ["vat_delivery_id"]
            isOneToOne: false
            referencedRelation: "vat_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "categories_vat_dine_in_id_fkey"
            columns: ["vat_dine_in_id"]
            isOneToOne: false
            referencedRelation: "vat_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "categories_vat_takeaway_id_fkey"
            columns: ["vat_takeaway_id"]
            isOneToOne: false
            referencedRelation: "vat_rates"
            referencedColumns: ["id"]
          },
        ]
      }
      category_supplements: {
        Row: {
          category_id: string
          created_at: string
          id: string
          product_id: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          category_id: string
          created_at?: string
          id?: string
          product_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          category_id?: string
          created_at?: string
          id?: string
          product_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "category_supplements_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "category_supplements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      charges: {
        Row: {
          amount_cents: number | null
          category: string
          created_at: string
          created_by: string | null
          end_date: string | null
          id: string
          label: string
          note: string | null
          periodicity: Database["public"]["Enums"]["charge_periodicity"]
          sort_order: number
          start_date: string
          updated_at: string
        }
        Insert: {
          amount_cents?: number | null
          category: string
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          id?: string
          label: string
          note?: string | null
          periodicity?: Database["public"]["Enums"]["charge_periodicity"]
          sort_order?: number
          start_date: string
          updated_at?: string
        }
        Update: {
          amount_cents?: number | null
          category?: string
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          id?: string
          label?: string
          note?: string | null
          periodicity?: Database["public"]["Enums"]["charge_periodicity"]
          sort_order?: number
          start_date?: string
          updated_at?: string
        }
        Relationships: []
      }
      devices: {
        Row: {
          created_at: string
          id: string
          last_seen_at: string | null
          name: string
          profile_id: string | null
          revoked_at: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          last_seen_at?: string | null
          name: string
          profile_id?: string | null
          revoked_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          last_seen_at?: string | null
          name?: string
          profile_id?: string | null
          revoked_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "devices_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      formula_items: {
        Row: {
          created_at: string
          formula_id: string
          id: string
          item_type: Database["public"]["Enums"]["formula_item_type"]
          label: string
          quantity: number
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          formula_id: string
          id?: string
          item_type?: Database["public"]["Enums"]["formula_item_type"]
          label: string
          quantity: number
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          formula_id?: string
          id?: string
          item_type?: Database["public"]["Enums"]["formula_item_type"]
          label?: string
          quantity?: number
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "formula_items_formula_id_fkey"
            columns: ["formula_id"]
            isOneToOne: false
            referencedRelation: "formulas"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_years: {
        Row: {
          closed_at: string
          closed_by: string | null
          end_date: string
          id: string
          reopened_at: string | null
          reopened_by: string | null
          start_date: string
        }
        Insert: {
          closed_at?: string
          closed_by?: string | null
          end_date: string
          id?: string
          reopened_at?: string | null
          reopened_by?: string | null
          start_date: string
        }
        Update: {
          closed_at?: string
          closed_by?: string | null
          end_date?: string
          id?: string
          reopened_at?: string | null
          reopened_by?: string | null
          start_date?: string
        }
        Relationships: []
      }
      invoices: {
        Row: {
          created_by: string | null
          credit_of: string | null
          customer_address: string
          customer_name: string
          id: string
          issued_at: string
          kind: Database["public"]["Enums"]["invoice_kind"]
          lines: Json
          number: string
          order_id: string | null
          order_number: string | null
          payments: Json
          sale_date: string
          seller: Json
          seq: number
          total_cents: number
          vat_mention: string | null
          year: number
        }
        Insert: {
          created_by?: string | null
          credit_of?: string | null
          customer_address?: string
          customer_name?: string
          id?: string
          issued_at?: string
          kind?: Database["public"]["Enums"]["invoice_kind"]
          lines?: Json
          number?: string
          order_id?: string | null
          order_number?: string | null
          payments?: Json
          sale_date?: string
          seller?: Json
          seq?: number
          total_cents?: number
          vat_mention?: string | null
          year?: number
        }
        Update: {
          created_by?: string | null
          credit_of?: string | null
          customer_address?: string
          customer_name?: string
          id?: string
          issued_at?: string
          kind?: Database["public"]["Enums"]["invoice_kind"]
          lines?: Json
          number?: string
          order_id?: string | null
          order_number?: string | null
          payments?: Json
          sale_date?: string
          seller?: Json
          seq?: number
          total_cents?: number
          vat_mention?: string | null
          year?: number
        }
        Relationships: []
      }
      formulas: {
        Row: {
          created_at: string
          description: string
          id: string
          product_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string
          id?: string
          product_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          product_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "formulas_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      offers: {
        Row: {
          active: boolean
          condition: string
          created_at: string
          description: string
          ends_on: string
          id: string
          name: string
          price_cents: number
          starts_on: string
          updated_at: string
          vat_delivery_id: string | null
          vat_dine_in_id: string | null
          vat_takeaway_id: string | null
        }
        Insert: {
          active?: boolean
          condition?: string
          created_at?: string
          description?: string
          ends_on: string
          id?: string
          name: string
          price_cents: number
          starts_on: string
          updated_at?: string
          vat_delivery_id?: string | null
          vat_dine_in_id?: string | null
          vat_takeaway_id?: string | null
        }
        Update: {
          active?: boolean
          condition?: string
          created_at?: string
          description?: string
          ends_on?: string
          id?: string
          name?: string
          price_cents?: number
          starts_on?: string
          updated_at?: string
          vat_delivery_id?: string | null
          vat_dine_in_id?: string | null
          vat_takeaway_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "offers_vat_delivery_id_fkey"
            columns: ["vat_delivery_id"]
            isOneToOne: false
            referencedRelation: "vat_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offers_vat_dine_in_id_fkey"
            columns: ["vat_dine_in_id"]
            isOneToOne: false
            referencedRelation: "vat_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offers_vat_takeaway_id_fkey"
            columns: ["vat_takeaway_id"]
            isOneToOne: false
            referencedRelation: "vat_rates"
            referencedColumns: ["id"]
          },
        ]
      }
      order_lines: {
        Row: {
          catalog_value_cents: number
          created_at: string
          id: string
          is_menu: boolean
          line_type: Database["public"]["Enums"]["line_type"]
          menu_supplement_cents: number
          offer_id: string | null
          order_id: string
          parent_line_id: string | null
          product_id: string | null
          product_name: string
          quantity: number
          total_ht_cents: number
          total_ttc_cents: number
          total_vat_cents: number
          unit_price_cents: number
          updated_at: string
          variant_id: string | null
          variant_name: string | null
          vat_rate_bp: number
        }
        Insert: {
          catalog_value_cents?: number
          created_at?: string
          id?: string
          is_menu?: boolean
          line_type?: Database["public"]["Enums"]["line_type"]
          menu_supplement_cents?: number
          offer_id?: string | null
          order_id: string
          parent_line_id?: string | null
          product_id?: string | null
          product_name: string
          quantity?: number
          total_ht_cents: number
          total_ttc_cents: number
          total_vat_cents: number
          unit_price_cents?: number
          updated_at?: string
          variant_id?: string | null
          variant_name?: string | null
          vat_rate_bp?: number
        }
        Update: {
          catalog_value_cents?: number
          created_at?: string
          id?: string
          is_menu?: boolean
          line_type?: Database["public"]["Enums"]["line_type"]
          menu_supplement_cents?: number
          offer_id?: string | null
          order_id?: string
          parent_line_id?: string | null
          product_id?: string | null
          product_name?: string
          quantity?: number
          total_ht_cents?: number
          total_ttc_cents?: number
          total_vat_cents?: number
          unit_price_cents?: number
          updated_at?: string
          variant_id?: string | null
          variant_name?: string | null
          vat_rate_bp?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_lines_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_lines_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_lines_parent_line_id_fkey"
            columns: ["parent_line_id"]
            isOneToOne: false
            referencedRelation: "order_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_lines_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          channel: Database["public"]["Enums"]["sales_channel"]
          created_at: string
          created_by: string | null
          device_id: string | null
          entry_mode: Database["public"]["Enums"]["entry_mode"]
          id: string
          note: string | null
          number_month: string | null
          number_seq: number | null
          order_number: string | null
          ordered_at: string | null
          sales_day_id: string
          service_mode: Database["public"]["Enums"]["service_mode"]
          source: Database["public"]["Enums"]["order_source"]
          status: Database["public"]["Enums"]["order_status"]
          updated_at: string
        }
        Insert: {
          channel?: Database["public"]["Enums"]["sales_channel"]
          created_at?: string
          created_by?: string | null
          device_id?: string | null
          entry_mode?: Database["public"]["Enums"]["entry_mode"]
          id?: string
          note?: string | null
          number_month?: string | null
          number_seq?: number | null
          order_number?: string | null
          ordered_at?: string | null
          sales_day_id: string
          service_mode?: Database["public"]["Enums"]["service_mode"]
          source?: Database["public"]["Enums"]["order_source"]
          status?: Database["public"]["Enums"]["order_status"]
          updated_at?: string
        }
        Update: {
          channel?: Database["public"]["Enums"]["sales_channel"]
          created_at?: string
          created_by?: string | null
          device_id?: string | null
          entry_mode?: Database["public"]["Enums"]["entry_mode"]
          id?: string
          note?: string | null
          number_month?: string | null
          number_seq?: number | null
          order_number?: string | null
          ordered_at?: string | null
          sales_day_id?: string
          service_mode?: Database["public"]["Enums"]["service_mode"]
          source?: Database["public"]["Enums"]["order_source"]
          status?: Database["public"]["Enums"]["order_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_sales_day_id_fkey"
            columns: ["sales_day_id"]
            isOneToOne: false
            referencedRelation: "sales_days"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_sales_day_id_fkey"
            columns: ["sales_day_id"]
            isOneToOne: false
            referencedRelation: "v_day_summary"
            referencedColumns: ["sales_day_id"]
          },
        ]
      }
      payment_methods: {
        Row: {
          active: boolean
          created_at: string
          id: string
          is_default: boolean
          kind: Database["public"]["Enums"]["payment_kind"]
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          is_default?: boolean
          kind: Database["public"]["Enums"]["payment_kind"]
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          is_default?: boolean
          kind?: Database["public"]["Enums"]["payment_kind"]
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount_cents: number
          created_at: string
          id: string
          order_id: string | null
          payment_method_id: string
          sales_day_id: string
          updated_at: string
        }
        Insert: {
          amount_cents: number
          created_at?: string
          id?: string
          order_id?: string | null
          payment_method_id: string
          sales_day_id: string
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          id?: string
          order_id?: string | null
          payment_method_id?: string
          sales_day_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_payment_method_id_fkey"
            columns: ["payment_method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_sales_day_id_fkey"
            columns: ["sales_day_id"]
            isOneToOne: false
            referencedRelation: "sales_days"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_sales_day_id_fkey"
            columns: ["sales_day_id"]
            isOneToOne: false
            referencedRelation: "v_day_summary"
            referencedColumns: ["sales_day_id"]
          },
        ]
      }
      platform_payouts: {
        Row: {
          created_at: string
          expected_cents: number
          id: string
          note: string | null
          period_end: string
          period_start: string
          platform_id: string
          received_cents: number | null
          received_on: string | null
          status: Database["public"]["Enums"]["payout_status"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          expected_cents: number
          id?: string
          note?: string | null
          period_end: string
          period_start: string
          platform_id: string
          received_cents?: number | null
          received_on?: string | null
          status?: Database["public"]["Enums"]["payout_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          expected_cents?: number
          id?: string
          note?: string | null
          period_end?: string
          period_start?: string
          platform_id?: string
          received_cents?: number | null
          received_on?: string | null
          status?: Database["public"]["Enums"]["payout_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_payouts_platform_id_fkey"
            columns: ["platform_id"]
            isOneToOne: false
            referencedRelation: "platforms"
            referencedColumns: ["id"]
          },
        ]
      }
      platforms: {
        Row: {
          active: boolean
          channel: Database["public"]["Enums"]["sales_channel"]
          commission_bp: number
          created_at: string
          id: string
          name: string
          payment_method_id: string | null
          payout_delay_days: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          channel: Database["public"]["Enums"]["sales_channel"]
          commission_bp?: number
          created_at?: string
          id?: string
          name: string
          payment_method_id?: string | null
          payout_delay_days?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          channel?: Database["public"]["Enums"]["sales_channel"]
          commission_bp?: number
          created_at?: string
          id?: string
          name?: string
          payment_method_id?: string | null
          payout_delay_days?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "platforms_payment_method_id_fkey"
            columns: ["payment_method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["id"]
          },
        ]
      }
      price_history: {
        Row: {
          changed_by: string | null
          channel: Database["public"]["Enums"]["sales_channel"] | null
          created_at: string
          id: string
          menu_supplement_cents: number | null
          price_cents: number
          product_id: string
          updated_at: string
          valid_from: string
        }
        Insert: {
          changed_by?: string | null
          channel?: Database["public"]["Enums"]["sales_channel"] | null
          created_at?: string
          id?: string
          menu_supplement_cents?: number | null
          price_cents: number
          product_id: string
          updated_at?: string
          valid_from?: string
        }
        Update: {
          changed_by?: string | null
          channel?: Database["public"]["Enums"]["sales_channel"] | null
          created_at?: string
          id?: string
          menu_supplement_cents?: number | null
          price_cents?: number
          product_id?: string
          updated_at?: string
          valid_from?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_history_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_channel_prices: {
        Row: {
          channel: Database["public"]["Enums"]["sales_channel"]
          created_at: string
          id: string
          menu_supplement_cents: number | null
          price_cents: number
          product_id: string
          updated_at: string
        }
        Insert: {
          channel: Database["public"]["Enums"]["sales_channel"]
          created_at?: string
          id?: string
          menu_supplement_cents?: number | null
          price_cents: number
          product_id: string
          updated_at?: string
        }
        Update: {
          channel?: Database["public"]["Enums"]["sales_channel"]
          created_at?: string
          id?: string
          menu_supplement_cents?: number | null
          price_cents?: number
          product_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_channel_prices_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variants: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          product_id: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          product_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          product_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          active: boolean
          category_id: string
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["product_kind"]
          menu_label: string | null
          menu_supplement_cents: number | null
          name: string
          price_cents: number
          sort_order: number
          updated_at: string
          vat_delivery_id: string | null
          vat_dine_in_id: string | null
          vat_takeaway_id: string | null
        }
        Insert: {
          active?: boolean
          category_id: string
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["product_kind"]
          menu_label?: string | null
          menu_supplement_cents?: number | null
          name: string
          price_cents: number
          sort_order?: number
          updated_at?: string
          vat_delivery_id?: string | null
          vat_dine_in_id?: string | null
          vat_takeaway_id?: string | null
        }
        Update: {
          active?: boolean
          category_id?: string
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["product_kind"]
          menu_label?: string | null
          menu_supplement_cents?: number | null
          name?: string
          price_cents?: number
          sort_order?: number
          updated_at?: string
          vat_delivery_id?: string | null
          vat_dine_in_id?: string | null
          vat_takeaway_id?: string | null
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
            foreignKeyName: "products_vat_delivery_id_fkey"
            columns: ["vat_delivery_id"]
            isOneToOne: false
            referencedRelation: "vat_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_vat_dine_in_id_fkey"
            columns: ["vat_dine_in_id"]
            isOneToOne: false
            referencedRelation: "vat_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_vat_takeaway_id_fkey"
            columns: ["vat_takeaway_id"]
            isOneToOne: false
            referencedRelation: "vat_rates"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          active: boolean
          created_at: string
          display_name: string
          id: string
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          display_name?: string
          id: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          display_name?: string
          id?: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Relationships: []
      }
      purchase_products: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          stock_item_id: string | null
          supplier: string | null
          unit_price_cents: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          stock_item_id?: string | null
          supplier?: string | null
          unit_price_cents: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          stock_item_id?: string | null
          supplier?: string | null
          unit_price_cents?: number
          updated_at?: string
        }
        Relationships: []
      }
      purchases: {
        Row: {
          cancelled_at: string | null
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          product_name: string
          purchase_date: string
          quantity: number
          stock_item_id: string | null
          supplier: string | null
          total_ttc_cents: number
          updated_at: string
          vat_rate_bp: number | null
        }
        Insert: {
          cancelled_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          product_name: string
          purchase_date: string
          quantity: number
          stock_item_id?: string | null
          supplier?: string | null
          total_ttc_cents: number
          updated_at?: string
          vat_rate_bp?: number | null
        }
        Update: {
          cancelled_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          product_name?: string
          purchase_date?: string
          quantity?: number
          stock_item_id?: string | null
          supplier?: string | null
          total_ttc_cents?: number
          updated_at?: string
          vat_rate_bp?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "purchases_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_days: {
        Row: {
          card_terminal_cents: number | null
          cash_counted_cents: number | null
          cash_float_end_cents: number | null
          cash_float_start_cents: number | null
          closing_comment: string | null
          created_at: string
          id: string
          locked_at: string | null
          locked_by: string | null
          meal_voucher_cents: number | null
          service_date: string
          status: Database["public"]["Enums"]["day_status"]
          updated_at: string
          validated_at: string | null
          validated_by: string | null
          z_ticket_cents: number | null
        }
        Insert: {
          card_terminal_cents?: number | null
          cash_counted_cents?: number | null
          cash_float_end_cents?: number | null
          cash_float_start_cents?: number | null
          closing_comment?: string | null
          created_at?: string
          id?: string
          locked_at?: string | null
          locked_by?: string | null
          meal_voucher_cents?: number | null
          service_date: string
          status?: Database["public"]["Enums"]["day_status"]
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
          z_ticket_cents?: number | null
        }
        Update: {
          card_terminal_cents?: number | null
          cash_counted_cents?: number | null
          cash_float_end_cents?: number | null
          cash_float_start_cents?: number | null
          closing_comment?: string | null
          created_at?: string
          id?: string
          locked_at?: string | null
          locked_by?: string | null
          meal_voucher_cents?: number | null
          service_date?: string
          status?: Database["public"]["Enums"]["day_status"]
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
          z_ticket_cents?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_days_locked_by_fkey"
            columns: ["locked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_days_validated_by_fkey"
            columns: ["validated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      settings: {
        Row: {
          backup_email: string
          business_address: string
          business_name: string
          business_phone: string
          invoice_footer: string
          legal_name: string
          siret: string
          cash_count_includes_float: boolean
          created_at: string
          default_cash_float_cents: number
          discrepancy_threshold_cents: number
          id: boolean
          timezone: string
          updated_at: string
          vat_regime: Database["public"]["Enums"]["vat_regime"]
        }
        Insert: {
          backup_email?: string
          business_address?: string
          business_name?: string
          business_phone?: string
          invoice_footer?: string
          legal_name?: string
          siret?: string
          cash_count_includes_float?: boolean
          created_at?: string
          default_cash_float_cents?: number
          discrepancy_threshold_cents?: number
          id?: boolean
          timezone?: string
          updated_at?: string
          vat_regime?: Database["public"]["Enums"]["vat_regime"]
        }
        Update: {
          backup_email?: string
          business_address?: string
          business_name?: string
          business_phone?: string
          invoice_footer?: string
          legal_name?: string
          siret?: string
          cash_count_includes_float?: boolean
          created_at?: string
          default_cash_float_cents?: number
          discrepancy_threshold_cents?: number
          id?: boolean
          timezone?: string
          updated_at?: string
          vat_regime?: Database["public"]["Enums"]["vat_regime"]
        }
        Relationships: []
      }
      stock_items: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          sort_order: number
          unit_label: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          sort_order?: number
          unit_label?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
          unit_label?: string
          updated_at?: string
        }
        Relationships: []
      }
      stock_movements: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          kind: Database["public"]["Enums"]["stock_movement_kind"]
          movement_date: string
          quantity: number
          reason: string | null
          stock_item_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind: Database["public"]["Enums"]["stock_movement_kind"]
          movement_date: string
          quantity: number
          reason?: string | null
          stock_item_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["stock_movement_kind"]
          movement_date?: string
          quantity?: number
          reason?: string | null
          stock_item_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      stock_rules: {
        Row: {
          applies_to: Database["public"]["Enums"]["stock_rule_scope"]
          category_id: string | null
          created_at: string
          id: string
          product_id: string | null
          stock_item_id: string
          units: number
          updated_at: string
        }
        Insert: {
          applies_to?: Database["public"]["Enums"]["stock_rule_scope"]
          category_id?: string | null
          created_at?: string
          id?: string
          product_id?: string | null
          stock_item_id: string
          units: number
          updated_at?: string
        }
        Update: {
          applies_to?: Database["public"]["Enums"]["stock_rule_scope"]
          category_id?: string | null
          created_at?: string
          id?: string
          product_id?: string | null
          stock_item_id?: string
          units?: number
          updated_at?: string
        }
        Relationships: []
      }
      vat_rates: {
        Row: {
          active: boolean
          created_at: string
          id: string
          label: string
          rate_bp: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          label: string
          rate_bp: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          label?: string
          rate_bp?: number
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      v_day_payments: {
        Row: {
          adjustment_cents: number | null
          paid_cents: number | null
          payment_method_id: string | null
          payment_method_kind:
            | Database["public"]["Enums"]["payment_kind"]
            | null
          payment_method_name: string | null
          sales_day_id: string | null
          service_date: string | null
          total_cents: number | null
        }
        Relationships: []
      }
      v_day_summary: {
        Row: {
          cancelled_value_cents: number | null
          discount_cents: number | null
          free_value_cents: number | null
          order_count: number | null
          revenue_ht_cents: number | null
          revenue_ttc_cents: number | null
          sale_adjustments_cents: number | null
          sales_day_id: string | null
          service_date: string | null
          status: Database["public"]["Enums"]["day_status"] | null
          vat_cents: number | null
        }
        Relationships: []
      }
      v_order_sales: {
        Row: {
          channel: Database["public"]["Enums"]["sales_channel"] | null
          entry_mode: Database["public"]["Enums"]["entry_mode"] | null
          order_count: number | null
          revenue_ttc_cents: number | null
          sales_day_id: string | null
          service_date: string | null
          service_mode: Database["public"]["Enums"]["service_mode"] | null
        }
        Relationships: []
      }
      v_product_sales: {
        Row: {
          catalog_value_cents: number | null
          category_id: string | null
          category_name: string | null
          line_type: Database["public"]["Enums"]["line_type"] | null
          product_id: string | null
          product_name: string | null
          quantity: number | null
          revenue_ttc_cents: number | null
          sales_day_id: string | null
          service_date: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_sales_day_id_fkey"
            columns: ["sales_day_id"]
            isOneToOne: false
            referencedRelation: "sales_days"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_sales_day_id_fkey"
            columns: ["sales_day_id"]
            isOneToOne: false
            referencedRelation: "v_day_summary"
            referencedColumns: ["sales_day_id"]
          },
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      v_stock_sales: {
        Row: {
          category_id: string | null
          is_menu: boolean | null
          line_type: Database["public"]["Enums"]["line_type"] | null
          product_id: string | null
          quantity: number | null
          service_date: string | null
        }
        Relationships: []
      }
      v_vat_by_rate: {
        Row: {
          revenue_ht_cents: number | null
          revenue_ttc_cents: number | null
          sales_day_id: string | null
          service_date: string | null
          vat_cents: number | null
          vat_rate_bp: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      close_fiscal_year: {
        Args: { p_end: string; p_start?: string }
        Returns: Database["public"]["Tables"]["fiscal_years"]["Row"]
      }
      reopen_fiscal_year: {
        Args: { p_id: string }
        Returns: Database["public"]["Tables"]["fiscal_years"]["Row"]
      }
      create_invoice: {
        Args: { p_customer_address?: string; p_customer_name: string; p_order_id: string }
        Returns: Database["public"]["Tables"]["invoices"]["Row"]
      }
      create_credit_note: {
        Args: { p_invoice_id: string }
        Returns: Database["public"]["Tables"]["invoices"]["Row"]
      }
      forget_trusted_devices: { Args: never; Returns: number }
      mfa_satisfied: { Args: never; Returns: boolean }
      resume_trusted_device: { Args: { p_token: string }; Returns: boolean }
      trust_device: { Args: { p_label?: string }; Returns: string }
      lock_month: { Args: { p_month: number; p_year: number }; Returns: number }
      set_day_payments: {
        Args: { p_payments: Json; p_service_date: string }
        Returns: string
      }
      save_order: {
        Args: { p_lines: Json; p_order: Json; p_payments: Json; p_service_date: string }
        Returns: string
      }
      reopen_day: {
        Args: { p_day_id: string; p_reason?: string }
        Returns: {
          card_terminal_cents: number | null
          cash_counted_cents: number | null
          cash_float_end_cents: number | null
          cash_float_start_cents: number | null
          closing_comment: string | null
          created_at: string
          id: string
          locked_at: string | null
          locked_by: string | null
          meal_voucher_cents: number | null
          service_date: string
          status: Database["public"]["Enums"]["day_status"]
          updated_at: string
          validated_at: string | null
          validated_by: string | null
          z_ticket_cents: number | null
        }
        SetofOptions: {
          from: "*"
          to: "sales_days"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      invoice_kind: "invoice" | "credit_note"
      adjustment_kind: "sale" | "payment"
      charge_periodicity: "once" | "monthly" | "yearly"
      day_status: "draft" | "validated" | "locked"
      entry_mode: "order" | "batch"
      formula_item_type: "bouchee" | "frites" | "boisson" | "sauce" | "autre"
      line_type: "sale" | "free" | "promo" | "cancellation" | "discount"
      order_source: "manual" | "tablet" | "import"
      order_status: "in_progress" | "served" | "cancelled"
      payment_kind: "cash" | "card" | "meal_voucher" | "platform" | "other"
      payout_status: "pending" | "received" | "discrepancy"
      product_kind: "item" | "formula" | "supplement"
      sales_channel: "direct" | "uber_eats" | "deliveroo" | "other"
      service_mode: "dine_in" | "takeaway" | "delivery"
      stock_movement_kind: "inventory" | "adjustment"
      stock_rule_scope: "all" | "menu" | "single"
      user_role: "admin" | "employee"
      vat_regime: "franchise" | "assujetti"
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
      invoice_kind: ["invoice", "credit_note"],
      adjustment_kind: ["sale", "payment"],
      charge_periodicity: ["once", "monthly", "yearly"],
      day_status: ["draft", "validated", "locked"],
      entry_mode: ["order", "batch"],
      formula_item_type: ["bouchee", "frites", "boisson", "sauce", "autre"],
      line_type: ["sale", "free", "promo", "cancellation", "discount"],
      order_source: ["manual", "tablet", "import"],
      order_status: ["in_progress", "served", "cancelled"],
      payment_kind: ["cash", "card", "meal_voucher", "platform", "other"],
      payout_status: ["pending", "received", "discrepancy"],
      product_kind: ["item", "formula", "supplement"],
      sales_channel: ["direct", "uber_eats", "deliveroo", "other"],
      service_mode: ["dine_in", "takeaway", "delivery"],
      stock_movement_kind: ["inventory", "adjustment"],
      stock_rule_scope: ["all", "menu", "single"],
      user_role: ["admin", "employee"],
      vat_regime: ["franchise", "assujetti"],
    },
  },
} as const
