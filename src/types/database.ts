/**
 * 云数据库结构类型（与云端 PostgreSQL 表一一对应）。
 *
 * 作用：给 cloud.database 提供类型推断，写错字段名或字段类型时在编译期就能发现。
 * 约束：修改云端表结构（加字段 / 改类型）时，需要同步更新这里的定义。
 * 数据表说明见 README「数据表结构」章节。
 */

interface TeammateRow {
  id: number
  nickname: string
  role_name: string | null
  avatar_color: string | null
  created_at: string
  updated_at: string
}

interface SkillRow {
  id: number
  name: string
  icon_text: string
  color: string
  category: string | null
  description: string | null
  created_at: string
  updated_at: string
}

interface SessionRow {
  id: number
  play_date: string
  start_time: string
  end_time: string
  note: string | null
  creator_name: string
  creator_teammate_id: number | null
  status: string
  created_at: string
  updated_at: string
}

interface SessionSeatRow {
  id: number
  session_id: number
  seat_index: number
  teammate_id: number | null
  skill_id: number | null
  is_locked: boolean
  signed_up_by: string | null
  created_at: string
  updated_at: string
}

interface TeammateSkillRow {
  teammate_id: number
  skill_id: number
}

export interface AppDatabase {
  Tables: {
    teammates: {
      Row: TeammateRow
      Insert: Omit<TeammateRow, 'id' | 'created_at' | 'updated_at'> & {
        id?: number
        created_at?: string
        updated_at?: string
      }
      Update: Partial<Omit<TeammateRow, 'id' | 'created_at'>>
      Relationships: [
        {
          foreignKeyName: 'teammate_skills_teammate_id_fkey'
          columns: ['id']
          isOneToOne: false
          referencedRelation: 'teammate_skills'
          referencedColumns: ['teammate_id']
        },
        {
          foreignKeyName: 'sessions_creator_teammate_id_fkey'
          columns: ['id']
          isOneToOne: false
          referencedRelation: 'sessions'
          referencedColumns: ['creator_teammate_id']
        },
        {
          foreignKeyName: 'session_seats_teammate_id_fkey'
          columns: ['id']
          isOneToOne: false
          referencedRelation: 'session_seats'
          referencedColumns: ['teammate_id']
        },
      ]
    }
    skills: {
      Row: SkillRow
      Insert: Omit<SkillRow, 'id' | 'created_at' | 'updated_at'> & {
        id?: number
        created_at?: string
        updated_at?: string
      }
      Update: Partial<Omit<SkillRow, 'id' | 'created_at'>>
      Relationships: [
        {
          foreignKeyName: 'teammate_skills_skill_id_fkey'
          columns: ['id']
          isOneToOne: false
          referencedRelation: 'teammate_skills'
          referencedColumns: ['skill_id']
        },
        {
          foreignKeyName: 'session_seats_skill_id_fkey'
          columns: ['id']
          isOneToOne: false
          referencedRelation: 'session_seats'
          referencedColumns: ['skill_id']
        },
      ]
    }
    sessions: {
      Row: SessionRow
      Insert: Omit<SessionRow, 'id' | 'created_at' | 'updated_at'> & {
        id?: number
        created_at?: string
        updated_at?: string
      }
      Update: Partial<Omit<SessionRow, 'id' | 'created_at'>>
      Relationships: [
        {
          foreignKeyName: 'sessions_creator_teammate_id_fkey'
          columns: ['creator_teammate_id']
          isOneToOne: false
          referencedRelation: 'teammates'
          referencedColumns: ['id']
        },
        {
          foreignKeyName: 'session_seats_session_id_fkey'
          columns: ['id']
          isOneToOne: false
          referencedRelation: 'session_seats'
          referencedColumns: ['session_id']
        },
      ]
    }
    session_seats: {
      Row: SessionSeatRow
      Insert: Omit<SessionSeatRow, 'id' | 'created_at' | 'updated_at'> & {
        id?: number
        created_at?: string
        updated_at?: string
      }
      Update: Partial<Omit<SessionSeatRow, 'id' | 'created_at'>>
      Relationships: [
        {
          foreignKeyName: 'session_seats_session_id_fkey'
          columns: ['session_id']
          isOneToOne: false
          referencedRelation: 'sessions'
          referencedColumns: ['id']
        },
        {
          foreignKeyName: 'session_seats_teammate_id_fkey'
          columns: ['teammate_id']
          isOneToOne: false
          referencedRelation: 'teammates'
          referencedColumns: ['id']
        },
        {
          foreignKeyName: 'session_seats_skill_id_fkey'
          columns: ['skill_id']
          isOneToOne: false
          referencedRelation: 'skills'
          referencedColumns: ['id']
        },
      ]
    }
    teammate_skills: {
      Row: TeammateSkillRow
      Insert: TeammateSkillRow
      Update: Partial<TeammateSkillRow>
      Relationships: [
        {
          foreignKeyName: 'teammate_skills_teammate_id_fkey'
          columns: ['teammate_id']
          isOneToOne: false
          referencedRelation: 'teammates'
          referencedColumns: ['id']
        },
        {
          foreignKeyName: 'teammate_skills_skill_id_fkey'
          columns: ['skill_id']
          isOneToOne: false
          referencedRelation: 'skills'
          referencedColumns: ['id']
        },
      ]
    }
  }
  Views: Record<string, never>
  Functions: Record<string, never>
}
