#!/usr/bin/env node
/**
 * MCP server of power-grid-library (stdio). Files are written to $PGL_OUT
 * (default ./power-grid-out).
 *
 *   { "mcpServers": { "power-grid": { "command": "npx", "args": ["-y", "power-grid-library", "mcp"] } } }
 */
import { startMcpServer } from '../src/agent/mcp.js';

startMcpServer();
