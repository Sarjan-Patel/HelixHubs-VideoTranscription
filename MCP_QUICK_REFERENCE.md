# Supabase MCP Server - Quick Reference

## Configuration Format

```json
{
  "mcpServers": {
    "supabase": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-supabase"],
      "env": {
        "SUPABASE_URL": "https://your-project.supabase.co",
        "SUPABASE_ANON_KEY": "your-anon-key",
        "SUPABASE_SERVICE_ROLE_KEY": "your-service-role-key"
      }
    }
  }
}
```

## Required Credentials

| Variable | Description | Where to Find |
|----------|-------------|---------------|
| `SUPABASE_URL` | Your Supabase project URL | Settings → API → Project URL |
| `SUPABASE_ANON_KEY` | Public/anonymous API key | Settings → API → Project API keys → `anon` `public` |
| `SUPABASE_SERVICE_ROLE_KEY` | Admin/service role key | Settings → API → Project API keys → `service_role` `secret` |

## Quick Setup

```bash
# Run the setup script
./setup-mcp.sh

# Or manually copy the example and edit
cp mcp-config.example.json mcp-config.json
# Edit mcp-config.json with your credentials
```

## After Configuration

1. ✅ Verify credentials are correct
2. 🔄 Restart Cursor
3. 🧪 Test the MCP connection by asking Cursor to query your Supabase database

## Common Commands (via MCP)

Once configured, you can use the MCP server to:

- Query database tables
- Insert/update/delete records
- Inspect database schema
- Manage storage buckets
- Handle authentication operations

Example: "Show me all tables in my Supabase database" or "Query the workspaces table"

---

📖 For detailed setup instructions, see [mcp-setup.md](./mcp-setup.md)

