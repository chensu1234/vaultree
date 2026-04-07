/**
 * cli.js — Command-line interface for vaultree
 */

'use strict';

const path    = require('path');
const os      = require('os');
const inquirer = require('inquirer');
const chalk   = require('chalk');

/** ANSI colour shortcuts */
const dim    = s => chalk.dim(s);
const green  = s => chalk.green(s);
const red    = s => chalk.red(s);
const cyan   = s => chalk.cyan(s);
const yellow = s => chalk.yellow(s);
const bold   = s => chalk.bold(s);

// ---------------------------------------------------------------------------
// Minimal argv parser — extracts --key=value, --key, and positional args.
// Does NOT interpret command names specially; command is argv[0].
// ---------------------------------------------------------------------------

function parseArgv(argv) {
  const args = { _: [] };
  const raw  = [...argv];

  while (raw.length) {
    const tok = raw.shift();
    if (tok === '--') { args._.push(...raw); break; }

    if (tok.startsWith('--')) {
      const eq = tok.indexOf('=');
      if (eq !== -1) {
        args[tok.slice(2, eq)] = tok.slice(eq + 1);
      } else if (raw.length && !raw[0].startsWith('-')) {
        args[tok.slice(2)] = raw.shift();
      } else {
        args[tok.slice(2)] = true;
      }
    } else if (tok.startsWith('-') && tok.length > 1) {
      // Short flag bundle: treat each char as a separate flag
      for (const c of tok.slice(1)) args[c] = true;
    } else {
      args._.push(tok);
    }
  }
  return args;
}

async function cli(vault, argv) {
  const args = parseArgv(argv);
  const cmd  = args._[0] || 'help';

  switch (cmd) {
    case 'init':
    case 'create':    { await cmdInit(vault, args);    break; }
    case 'unlock':    { await cmdUnlock(vault, args);   break; }
    case 'lock':      { vault.lock(); console.log(green('🔒 Vault locked.')); break; }
    case 'ls':
    case 'list':      { cmdList(vault, args);           break; }
    case 'get':       { cmdGet(vault, args);            break; }
    case 'set':       { await cmdSet(vault, args);       break; }
    case 'del':
    case 'delete':    { cmdDelete(vault, args);         break; }
    case 'export':    { cmdExport(vault, args);          break; }
    case 'audit':     { cmdAudit(vault, args);           break; }
    case 'rotate':    { await cmdRotate(vault, args);    break; }
    case 'cp':        { await cmdCp(vault, args);         break; }
    case 'status':    { cmdStatus(vault);                break; }
    case 'help':
    case '--help':
    case '-h':        { showHelp();                      break; }
    default:
      console.error(red(`Unknown command: "${cmd}"`));
      showHelp();
  }
}

function showHelp() {
  console.log(`
vaultree 🌳  —  Encrypted local secrets vault

Usage: vaultree <command> [options]

Commands:
  init <name>              Create a new vault
  unlock [name]            Unlock a vault
  lock                     Lock the active vault
  ls [tag]                 List secret keys
  get <key> [--clip]       Get a secret
  set <key> [value]        Create or update a secret
  del <key>                Delete a secret
  export [--env] [--file]  Export all secrets as .env
  audit [--lines N]        Show audit log
  rotate [name]            Rotate master password
  cp <key> <to-vault>      Copy secret to another vault
  status                   Show vault status

Run "vaultree <command> --help" for per-command options.
`.trim());
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

async function cmdInit(vault, args) {
  const name     = args._[1] || args.name || await prompt('Vault name:');
  const password = args.password || await promptPassword('Master password: ');

  if (!name || !password) {
    console.error(red('Name and password are required.'));
    process.exit(1);
  }

  // When --password is given non-interactively, skip confirm prompt
  const confirm = args.password
    ? args.password
    : await promptPassword('Confirm password: ');

  if (password !== confirm) {
    console.error(red('Passwords do not match.'));
    process.exit(1);
  }

  try {
    vault.create(name, password);
    console.log(green(`✅ Vault "${name}" created at ${vault.vaultDir}`));
    console.log(dim('  Run: vaultree unlock ' + name));
  } catch (err) {
    console.error(red('Failed to create vault:'), err.message);
    process.exit(1);
  }
}

async function cmdUnlock(vault, args) {
  const name     = args._[1] || args.name || await prompt('Vault name:');
  const password = args.password || await promptPassword('Master password: ');

  try {
    vault.unlock(name, password);
    console.log(green(`🔓 Vault "${name}" unlocked.`));
    console.log(dim('  Vault will lock on process exit. Use "vaultree lock" to lock manually.'));
    const entries = vault.list();
    console.log(dim(`  ${entries.length} secret(s) found.`));
  } catch (err) {
    console.error(red('Unlock failed:'), err.message);
    process.exit(1);
  }
}

function cmdList(vault, args) {
  let entries = vault.list();
  // vaultree ls [tag]
  if (args._.length > 1) {
    entries = entries.filter(e => e.tags.includes(args._[1]));
  }

  if (entries.length === 0) {
    console.log(dim('(empty vault)'));
    return;
  }

  const unlocked = vault.masterKey !== null;
  console.log(`\n${bold('KEY').padEnd(30)} ${bold('TAGS').padEnd(20)} ${bold('NOTE')}`);
  console.log(dim('─'.repeat(70)));
  entries.forEach(e => {
    const tags = (e.tags.join(', ') || '—').padEnd(20);
    const note = e.note ? e.note.substring(0, 40) : dim('—');
    const ttl  = e.ttl ? yellow(` [TTL: ${e.ttl}]`) : '';
    console.log(`  ${cyan(e.key.padEnd(30))} ${dim(tags)} ${note}${ttl}`);
  });
  console.log(dim(`\n${entries.length} secret(s). ${unlocked ? green('🔓 unlocked') : red('🔒 locked')}`));
}

async function cmdGet(vault, args) {
  const key = args._[1] || args.key;

  if (!key) {
    console.error(red('Usage: vaultree get <key> [--clip]'));
    process.exit(1);
  }

  const entry = vault.get(key);
  if (!entry) {
    console.error(red(`Secret "${key}" not found or expired.`));
    process.exit(1);
  }

  if (args.clip) {
    try {
      const clipboardy = require('clipboardy');
      clipboardy.writeSync(entry.value);
      console.log(green(`✅ Copied "${key}" to clipboard (cleared in 30s).`));
      setTimeout(() => { try { clipboardy.writeSync(''); } catch {} }, 30_000);
    } catch {
      console.error(red('clipboardy not installed. Run: npm install clipboardy'));
      process.exit(1);
    }
  } else if (args.env) {
    console.log(`${key}=${entry.value}`);
  } else {
    console.log(entry.value);
  }
}

async function cmdSet(vault, args) {
  const key = args._[1] || args.key;

  if (!key) {
    console.error(red('Usage: vaultree set <key> [value]'));
    process.exit(1);
  }

  let value;
  if (args.file) {
    value = require('fs').readFileSync(args.file, 'utf8').trim();
  } else if (args.generate) {
    const len = parseInt(args.generate, 10);
    if (isNaN(len) || len < 8 || len > 1024) {
      console.error(red('Generate length must be between 8 and 1024.'));
      process.exit(1);
    }
    const crypto = require('crypto');
    value = crypto.randomBytes(Math.ceil(len * 0.75))
      .toString('base64').replace(/[/+=]/g, '').substring(0, len);
    console.log(dim(`  Generated ${len}-char random value.`));
  } else if (args.value !== undefined) {
    value = args.value;
  } else if (args._.length > 2) {
    value = args._.slice(2).join(' ');
  } else {
    value = await promptPassword('Secret value: ');
    if (!value) { console.error(red('Value cannot be empty.')); process.exit(1); }
  }

  let ttl = null;
  if (args.ttl) {
    const m = args.ttl.match(/^(\d+)([dhm])$/);
    if (!m) {
      console.error(red('TTL format must be: <number>d | <number>h | <number>m  (e.g. 7d, 24h, 30m)'));
      process.exit(1);
    }
    const ms = { d: 86400, h: 3600, m: 60 }[m[2]] * 1000;
    ttl = new Date(Date.now() + parseInt(m[1], 10) * ms).toISOString();
  }

  try {
    const entry = vault.set(key, value, {
      tags: Array.isArray(args.tag) ? args.tag : (args.tag ? [args.tag] : []),
      note: args.note || '',
      ttl,
    });
    const existing = vault.list().find(e => e.key === key);
    console.log(`${(existing && existing.created !== entry.created) ? green('Updated') : green('Created')} "${key}"`);
    if (entry.ttl) console.log(dim(`  TTL: ${entry.ttl}`));
  } catch (err) {
    console.error(red('Failed to save:'), err.message);
    process.exit(1);
  }
}

function cmdDelete(vault, args) {
  const key = args._[1] || args.key;
  if (!key) { console.error(red('Usage: vaultree del <key>')); process.exit(1); }
  const ok = vault.delete(key);
  if (ok) console.log(green(`Deleted "${key}".`));
  else { console.error(red(`Secret "${key}" not found.`)); process.exit(1); }
}

function cmdExport(vault, args) {
  let output = vault.exportEnv();
  if (args.env) output = '# Generated by vaultree on ' + new Date().toISOString() + '\n' + output;
  if (args.file) {
    require('fs').writeFileSync(args.file, output + '\n', { mode: 0o600 });
    console.log(green(`Exported ${vault.list().length} secrets to ${args.file}`));
  } else {
    process.stdout.write(output + '\n');
  }
}

function cmdAudit(vault, args) {
  const auditFile = path.join(vault.configDir, 'audit.log');
  if (!require('fs').existsSync(auditFile)) { console.log(dim('(no audit log yet)')); return; }

  let lines = require('fs').readFileSync(auditFile, 'utf8')
    .split('\n').filter(Boolean)
    .slice(-(args.lines || 50)).reverse();

  if (args.vault) {
    lines = lines.filter(l => { try { return JSON.parse(l).vault === args.vault; } catch { return false; } });
  }

  console.log(bold('\n  TS                     ACTION  VAULT              SECRET'));
  console.log(dim('  ' + '─'.repeat(70)));
  lines.forEach(line => {
    try {
      const e = JSON.parse(line);
      const ts   = dim(e.ts.substring(0, 19));
      const act  = e.action.padEnd(8);
      const vname= e.vault.padEnd(18);
      const sec  = e.secret || dim('—');
      console.log(`  ${ts}  ${green(act)} ${cyan(vname)} ${sec} ${dim(`(${e.user})`)}`);
    } catch {}
  });
}

async function cmdRotate(vault, args) {
  const name = args._[1] || args.name || vault.activeName;
  if (!name) { console.error(red('Specify a vault name or unlock one first.')); process.exit(1); }

  const currentPw = await promptPassword('Current master password: ');
  const newPw     = await promptPassword('New master password: ');
  const confirm   = await promptPassword('Confirm new password: ');
  if (newPw !== confirm) { console.error(red('New passwords do not match.')); process.exit(1); }

  vault.unlock(name, currentPw);
  const entries = vault.list().map(e => ({ ...vault.get(e.key) }));
  vault.lock();

  const fs = require('fs');
  fs.unlinkSync(path.join(vault.vaultDir, `${name}.vault`));
  vault.create(name, newPw);
  vault.unlock(name, newPw);
  entries.forEach(e => vault.set(e.key, e.value, { tags: e.tags, note: e.note, ttl: e.ttl }));
  vault.lock();

  console.log(green(`🔄 Vault "${name}" rotated with ${entries.length} secrets preserved.`));
}

async function cmdCp(vault, args) {
  const key = args._[1] || args.key;
  const to  = args._[2] || args.to;
  if (!key || !to) { console.error(red('Usage: vaultree cp <key> <to-vault>')); process.exit(1); }

  const entry = vault.get(key);
  if (!entry) { console.error(red(`Secret "${key}" not found.`)); process.exit(1); }
  if (!vault.listVaults().includes(to)) { console.error(red(`Vault "${to}" does not exist.`)); process.exit(1); }

  const toPassword = await promptPassword(`Password for "${to}": `);
  vault.unlock(to, toPassword);
  vault.set(key, entry.value, { tags: entry.tags, note: entry.note, ttl: entry.ttl });
  vault.lock();
  console.log(green(`Copied "${key}" → "${to}".`));
}

function cmdStatus(vault) {
  const vaults = vault.listVaults();
  console.log(`\n${bold('vaultree')}  ·  encrypted secrets vault`);
  console.log(dim('─'.repeat(40)));
  console.log(`  Config dir : ${vault.configDir}`);
  console.log(`  Vault dir  : ${vault.vaultDir}`);
  console.log(`  Vaults     : ${vaults.length}`);
  vaults.forEach(n => {
    const active = vault.activeName === n;
    console.log(`    ${active ? green('◉') : dim('○')} ${n}`);
  });
  console.log(`  Active     : ${vault.activeVault ? green(vault.activeName) : red('none')}`);
  console.log(`  Status     : ${vault.masterKey ? green('🔓 unlocked') : red('🔒 locked')}`);
  console.log('');
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function prompt(question) {
  return inquirer.prompt([{ type: 'input', name: 'answer', message: question }]).then(a => a.answer);
}

function promptPassword(question) {
  return inquirer.prompt([{ type: 'password', name: 'answer', message: question, mask: '•' }]).then(a => a.answer);
}

module.exports = { cli };
