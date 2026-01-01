# Supabase MCP Server Setup

This guide will help you configure the Supabase MCP (Model Context Protocol) server for use with Cursor.

## Prerequisites

- Node.js 20+ installed
- A Supabase project with the following credentials:
  - Project URL
  - Anon (public) key
  - Service role key (for server-side operations)

## Quick Setup (Automated)

Run the setup script to interactively configure the MCP server:

```bash
./setup-mcp.sh
```

The script will:
1. Check for Node.js 20+
2. Prompt for your Supabase credentials
3. Generate the `mcp-config.json` file
4. Provide next steps for integration with Cursor

## Manual Configuration Steps

### 1. Get Your Supabase Credentials

1. Go to your [Supabase Dashboard](https://app.supabase.com/)
2. Select your project
3. Navigate to **Settings** → **API**
4. Copy the following values:
   - **Project URL**: Found in the "Project URL" section
   - **anon/public key**: Found in the "Project API keys" section (labeled as `anon` `public`)
   - **service_role key**: Found in the "Project API keys" section (labeled as `service_role` `secret`)

### 2. Configure MCP Server

The MCP server can be configured in one of two ways:

#### Option A: Using Cursor Settings (Recommended)

Cursor typically stores MCP server configurations in its settings. Follow these steps:

1. Open Cursor Settings:
   - **macOS**: `Cmd + ,` or `Cursor` → `Settings`
   - **Windows/Linux**: `Ctrl + ,` or `File` → `Preferences` → `Settings`
   
2. Search for "MCP" or navigate to the MCP section

3. Click "Add MCP Server" or edit the MCP servers configuration

4. Add the following configuration:
   ```json
   {
     "name": "supabase",
     "command": "npx",
     "args": ["-y", "@modelcontextprotocol/server-supabase"],
     "env": {
       "SUPABASE_URL": "https://your-project.supabase.co",
       "SUPABASE_ANON_KEY": "your-anon-key-here",
       "SUPABASE_SERVICE_ROLE_KEY": "your-service-role-key-here"
     }
   }
   ```

   Or configure via the UI:
   - **Name**: `supabase`
   - **Command**: `npx`
   - **Args**: `-y @modelcontextprotocol/server-supabase` (space-separated)
   - **Environment Variables**:
     - `SUPABASE_URL`: Your project URL
     - `SUPABASE_ANON_KEY`: Your anon key
     - `SUPABASE_SERVICE_ROLE_KEY`: Your service role key

#### Option B: Using Configuration File

Some MCP setups use a configuration file. If your Cursor setup supports it:

1. Copy `mcp-config.example.json` to `mcp-config.json`:
   ```bash
   cp mcp-config.example.json mcp-config.json
   ```

2. Edit `mcp-config.json` and replace the placeholder values with your actual Supabase credentials

3. Place the file in the location where Cursor expects MCP configuration (this may vary by platform)

### 3. Restart Cursor

After configuring the MCP server, restart Cursor to load the new configuration.

## Security Notes

⚠️ **Important Security Considerations:**

1. **Service Role Key**: This key has admin access to your Supabase project. Keep it secure and never commit it to version control.
2. **Anon Key**: This key is safe to expose (it's public), but it's still best practice to avoid committing it to version control.
3. **Environment Variables**: Consider using environment variables or a secrets manager instead of hardcoding credentials.

## Using the MCP Server

Once configured, the Supabase MCP server provides the following capabilities:

- **Database Queries**: Query your Supabase PostgreSQL database
- **Table Operations**: Insert, update, delete records
- **Schema Inspection**: View table schemas and relationships
- **Storage Operations**: Manage Supabase Storage buckets and files
- **Auth Operations**: Manage users and authentication

## Troubleshooting

### MCP Server Not Loading

1. Ensure Node.js 20+ is installed: `node --version`
2. Check that the credentials are correct
3. Verify the Supabase project URL is accessible
4. Check Cursor's logs for error messages

### Permission Errors

- Ensure the service role key has the necessary permissions
- Check RLS (Row Level Security) policies if queries fail
- Verify the anon key is correct if using public operations

### Connection Issues

- Verify your Supabase project is active
- Check your internet connection
- Ensure firewall/network settings allow connections to Supabase

## Additional Resources

- [Supabase MCP Server Documentation](https://github.com/modelcontextprotocol/servers/tree/main/src/supabase)
- [Model Context Protocol Specification](https://modelcontextprotocol.io/)
- [Supabase Documentation](https://supabase.com/docs)

