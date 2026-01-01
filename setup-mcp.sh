#!/bin/bash

# Supabase MCP Server Setup Script
# This script helps you set up the Supabase MCP server configuration

echo "🚀 Supabase MCP Server Setup"
echo "=============================="
echo ""

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install Node.js 20+ first."
    exit 1
fi

NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt 20 ]; then
    echo "❌ Node.js version 20+ is required. Current version: $(node -v)"
    exit 1
fi

echo "✅ Node.js $(node -v) detected"
echo ""

# Prompt for Supabase credentials
read -p "Enter your Supabase Project URL (e.g., https://xxx.supabase.co): " SUPABASE_URL
read -p "Enter your Supabase Anon Key: " SUPABASE_ANON_KEY
read -p "Enter your Supabase Service Role Key: " SUPABASE_SERVICE_ROLE_KEY

# Validate inputs
if [ -z "$SUPABASE_URL" ] || [ -z "$SUPABASE_ANON_KEY" ] || [ -z "$SUPABASE_SERVICE_ROLE_KEY" ]; then
    echo "❌ All fields are required. Please run the script again."
    exit 1
fi

# Create mcp-config.json
cat > mcp-config.json << EOF
{
  "mcpServers": {
    "supabase": {
      "command": "npx",
      "args": [
        "-y",
        "@modelcontextprotocol/server-supabase"
      ],
      "env": {
        "SUPABASE_URL": "$SUPABASE_URL",
        "SUPABASE_ANON_KEY": "$SUPABASE_ANON_KEY",
        "SUPABASE_SERVICE_ROLE_KEY": "$SUPABASE_SERVICE_ROLE_KEY"
      }
    }
  }
}
EOF

echo ""
echo "✅ Configuration file created: mcp-config.json"
echo ""
echo "📋 Next Steps:"
echo "1. Review the configuration in mcp-config.json"
echo "2. If using Cursor, you may need to:"
echo "   - Copy the configuration to Cursor's MCP settings, OR"
echo "   - Place this file in the appropriate location for Cursor to detect it"
echo "3. Restart Cursor to load the MCP server"
echo ""
echo "🔒 Security Reminder:"
echo "   - mcp-config.json contains sensitive credentials"
echo "   - It has been added to .gitignore to prevent accidental commits"
echo "   - Never share or commit your credentials"
echo ""

