#!/usr/bin/env node
/**
 * amazon-scraper-api-mcp - MCP server exposing Amazon Scraper API tools to
 * any MCP client (Claude Desktop, Cursor, Continue, etc.).
 *
 * Install (once the package is published):
 *   npx amazon-scraper-api-mcp
 *
 * Configure in Claude Desktop's claude_desktop_config.json:
 *   {
 *     "mcpServers": {
 *       "amazon-scraper": {
 *         "command": "npx",
 *         "args": ["-y", "amazon-scraper-api-mcp"],
 *         "env": { "ASA_API_KEY": "asa_live_..." }
 *       }
 *     }
 *   }
 *
 * Tools exposed:
 *   - amazon_product: fetch a single product by ASIN
 *   - amazon_search: search Amazon by keyword
 *   - amazon_offers: all sellers' offers for an ASIN
 *   - amazon_bestsellers: a Best Sellers / New Releases chart page (50 ranks)
 *   - amazon_bestseller_categories: Best Sellers category ids (free)
 *   - amazon_batch_create: queue up to 1000 items for async processing
 *   - amazon_batch_status: poll a batch job's progress
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ErrorCode,
  McpError,
} from '@modelcontextprotocol/sdk/types.js';
import { AmazonScraperAPI } from 'amazon-scraper-api-sdk';
import { TOOLS, callTool, UnknownToolError } from './tools.js';

const API_KEY = process.env.ASA_API_KEY;
if (!API_KEY) {
  console.error(
    '[amazonscraperapi-mcp] Missing ASA_API_KEY environment variable. Get one at https://app.amazonscraperapi.com'
  );
  process.exit(1);
}

const client = new AmazonScraperAPI(API_KEY);

const server = new Server(
  { name: 'amazonscraperapi', version: '0.2.0' },
  { capabilities: { tools: {} } }
);

// ─── Tool catalogue ────────────────────────────────────────────────
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

// ─── Tool dispatcher ──────────────────────────────────────────────
server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args } = req.params;
  let result: unknown;
  try {
    result = await callTool(client, name, args as Record<string, unknown>);
  } catch (e: any) {
    if (e instanceof UnknownToolError) throw new McpError(ErrorCode.MethodNotFound, e.message);
    throw new McpError(
      ErrorCode.InternalError,
      e?.message ?? 'Amazon Scraper API request failed'
    );
  }
  return {
    content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
  };
});

// ─── Start ─────────────────────────────────────────────────────────
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('[amazonscraperapi-mcp] ready on stdio');
}

main().catch((e) => {
  console.error('[amazonscraperapi-mcp] fatal:', e);
  process.exit(1);
});
