const { createClient } = require('@supabase/supabase-js')
const fs = require('fs')
const path = require('path')

const supabaseUrl = 'https://vizldeczqzzlaszbazqt.supabase.co'
const supabaseServiceKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZpemxkZWN6cXp6bGFzemJhenF0Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc2NzA2MjE2MiwiZXhwIjoyMDgyNjM4MTYyfQ.u9X4vXdlBeklYAX1JHdJ3EQxtCIPxdtpXS5zuOJgw7E'

const supabase = createClient(supabaseUrl, supabaseServiceKey)

async function runMigrations() {
  const migrationsDir = path.join(__dirname, '../supabase/migrations')
  const files = fs.readdirSync(migrationsDir).sort()

  for (const file of files) {
    if (!file.endsWith('.sql')) continue

    console.log(`Running migration: ${file}`)
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8')

    // Split by semicolons but be careful with functions
    const statements = sql
      .replace(/\r\n/g, '\n')
      .split(/;(?=\s*(?:--|CREATE|ALTER|INSERT|DROP|$))/g)
      .map(s => s.trim())
      .filter(s => s && !s.startsWith('--'))

    for (const statement of statements) {
      if (!statement) continue
      try {
        const { error } = await supabase.rpc('exec_sql', { query: statement + ';' })
        if (error) {
          console.error(`Error executing statement:`, error.message)
          console.error(`Statement:`, statement.substring(0, 100) + '...')
        }
      } catch (e) {
        console.error(`Exception:`, e.message)
      }
    }
    console.log(`Completed: ${file}`)
  }
}

runMigrations().catch(console.error)
