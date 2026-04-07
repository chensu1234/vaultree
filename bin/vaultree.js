#!/usr/bin/env node
/**
 * vaultree — Encrypted Local Secrets Vault
 * Main entry point
 */

'use strict';

const path = require('path');
const fs   = require('fs');
const os   = require('os');

// Resolve paths relative to this script's location
const SCRIPT_DIR  = path.dirname(__filename);
const PROJECT_DIR = path.join(SCRIPT_DIR, '..');
const LIB_DIR     = path.join(PROJECT_DIR, 'lib');
const CONFIG_DIR  = process.env.VAULTTREE_CONFIG_DIR || path.join(os.homedir(), '.config', 'vaultree');
const VAULT_DIR   = process.env.VAULTTREE_VAULT_DIR  || path.join(CONFIG_DIR, 'vault');

// Ensure directories exist (mode 0o700 for security)
[CONFIG_DIR, VAULT_DIR].forEach(d => {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
});

// Inject lib/ into module search path so `require('./vault')` resolves
module.paths.unshift(LIB_DIR);

const { Vault } = require(path.join(LIB_DIR, 'vault'));
const { cli }   = require(path.join(LIB_DIR, 'cli'));

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

async function main() {
  const vault = new Vault({
    vaultDir:  VAULT_DIR,
    configDir: CONFIG_DIR,
  });

  // Check if any vault exists; if not and user didn't run `init`, show hint
  let vaultFiles;
  try {
    vaultFiles = fs.readdirSync(VAULT_DIR).filter(f => f.endsWith('.vault'));
  } catch {
    vaultFiles = [];
  }

  const subcmd = process.argv[2];
  if (vaultFiles.length === 0 && subcmd !== 'init' && subcmd !== 'help' && subcmd !== '--help' && subcmd !== '-h') {
    console.error('\n[vaultree] No vault found. Run "vaultree init" to create one.\n');
    process.exit(1);
  }

  await cli(vault, process.argv.slice(2));
}

main().catch(err => {
  console.error('\n[vaultree] Fatal:', err.message);
  process.exit(1);
});
