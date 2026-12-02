
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "contest_participants": {
                  Row: {
                    "contest_id": string,"joined_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contest_id": string,"joined_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "contest_id"?: string,"joined_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contest_participants_contest_id_fkey"
      columns: ["contest_id"]
isOneToOne: false
      referencedRelation: "contests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contest_participants_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"contest_solves": {
                  Row: {
                    "contest_id": string,"problem_id": string,"solved_at": string,"submission_id": string,"user_id": string,"wrong_attempts": number
                  }
                  ComputedFields: never
                  Insert: {
                    "contest_id": string,"problem_id": string,"solved_at": string,"submission_id": string,"user_id": string,"wrong_attempts"?: number
                  }
                  Update: {
                    "contest_id"?: string,"problem_id"?: string,"solved_at"?: string,"submission_id"?: string,"user_id"?: string,"wrong_attempts"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "contest_solves_contest_id_fkey"
      columns: ["contest_id"]
isOneToOne: false
      referencedRelation: "contests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contest_solves_problem_id_fkey"
      columns: ["problem_id"]
isOneToOne: false
      referencedRelation: "problems"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contest_solves_submission_id_fkey"
      columns: ["submission_id"]
isOneToOne: false
      referencedRelation: "submissions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contest_solves_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"contests": {
                  Row: {
                    "created_at": string,"created_by": string | null,"description": string,"ends_at": string,"id": string,"is_published": boolean,"starts_at": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"description"?: string,"ends_at": string,"id"?: string,"is_published"?: boolean,"starts_at": string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"description"?: string,"ends_at"?: string,"id"?: string,"is_published"?: boolean,"starts_at"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contests_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"problem_access_violations": {
                  Row: {
                    "event_id": string,"occurred_at": string,"problem_id": string,"user_id": string
                  }
                  Insert: {
                    "event_id": string,"occurred_at"?: string,"problem_id": string,"user_id": string
                  }
                  Update: {
                    "event_id"?: string,"occurred_at"?: string,"problem_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "problem_access_violations_problem_id_fkey"
      columns: ["problem_id"]
isOneToOne: false
      referencedRelation: "problems"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "problem_access_violations_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"problems": {
                  Row: {
                    "allowed_languages": (string)[],"contest_id": string,"created_at": string,"id": string,"memory_limit_mb": number,"position": number,"starter_code": NonNullable<Json>,"statement": string,"time_limit_ms": number,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allowed_languages"?: (string)[],"contest_id": string,"created_at"?: string,"id"?: string,"memory_limit_mb"?: number,"position"?: number,"starter_code"?: NonNullable<Json>,"statement"?: string,"time_limit_ms"?: number,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "allowed_languages"?: (string)[],"contest_id"?: string,"created_at"?: string,"id"?: string,"memory_limit_mb"?: number,"position"?: number,"starter_code"?: NonNullable<Json>,"statement"?: string,"time_limit_ms"?: number,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "problems_contest_id_fkey"
      columns: ["contest_id"]
isOneToOne: false
      referencedRelation: "contests"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"display_name": string,"id": string,"is_admin": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name": string,"id": string,"is_admin"?: boolean
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string,"id"?: string,"is_admin"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"submissions": {
                  Row: {
                    "attempts": number,"compile_output": string | null,"contest_id": string,"created_at": string,"custom_input": string | null,"error": string | null,"finished_at": string | null,"id": string,"kind": string,"language": string,"max_memory_kb": number | null,"max_time_ms": number | null,"passed_count": number,"problem_id": string,"results": NonNullable<Json>,"source_code": string,"started_at": string | null,"status": string,"total_count": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"compile_output"?: string | null,"contest_id": string,"created_at"?: string,"custom_input"?: string | null,"error"?: string | null,"finished_at"?: string | null,"id"?: string,"kind": string,"language": string,"max_memory_kb"?: number | null,"max_time_ms"?: number | null,"passed_count"?: number,"problem_id": string,"results"?: NonNullable<Json>,"source_code": string,"started_at"?: string | null,"status"?: string,"total_count"?: number,"user_id": string
                  }
                  Update: {
                    "attempts"?: number,"compile_output"?: string | null,"contest_id"?: string,"created_at"?: string,"custom_input"?: string | null,"error"?: string | null,"finished_at"?: string | null,"id"?: string,"kind"?: string,"language"?: string,"max_memory_kb"?: number | null,"max_time_ms"?: number | null,"passed_count"?: number,"problem_id"?: string,"results"?: NonNullable<Json>,"source_code"?: string,"started_at"?: string | null,"status"?: string,"total_count"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "submissions_contest_id_fkey"
      columns: ["contest_id"]
isOneToOne: false
      referencedRelation: "contests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "submissions_problem_id_fkey"
      columns: ["problem_id"]
isOneToOne: false
      referencedRelation: "problems"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "submissions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"test_cases": {
                  Row: {
                    "created_at": string,"expected_output": string,"id": string,"input": string,"is_sample": boolean,"position": number,"problem_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expected_output"?: string,"id"?: string,"input"?: string,"is_sample"?: boolean,"position"?: number,"problem_id": string
                  }
                  Update: {
                    "created_at"?: string,"expected_output"?: string,"id"?: string,"input"?: string,"is_sample"?: boolean,"position"?: number,"problem_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "test_cases_problem_id_fkey"
      columns: ["problem_id"]
isOneToOne: false
      referencedRelation: "problems"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "leaderboard": {
                  Row: {
                    "contest_id": string,"display_name": string,"finish_time_secs": number | null,"last_solved_at": string | null,"rank": number | null,"solved_count": number | null,"user_id": string,"wrong_attempts": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "contest_participants_contest_id_fkey"
      columns: ["contest_id"]
isOneToOne: false
      referencedRelation: "contests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contest_participants_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "can_view_contest_problems":
{ Args: { "p_contest_id": string }; Returns: boolean
                           },
"admin_clear_problem_access_lock":
{ Args: { "p_problem_id": string,"p_user_id": string }; Returns: boolean
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_problem_access_locked":
{ Args: { "p_problem_id": string }; Returns: boolean
                           },
"queue_stats":
{ Args: Record<PropertyKey, never>; Returns: {
              "judged_last_5_min": number,"oldest_queued_secs": number,"queued": number,"running": number
            }[]
                           },
"submit_code":
{ Args: { "p_custom_input"?: string,"p_kind"?: string,"p_language": string,"p_problem_id": string,"p_source_code": string }; Returns: string
                           },
"record_problem_access_violation":
{ Args: { "p_event_id": string,"p_problem_id": string }; Returns: {
              "is_locked": boolean,"violation_count": number
            }[]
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
