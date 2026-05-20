#!/usr/bin/env node
/**
 * Interactive script to generate a bcrypt password hash for .env
 * Usage: npm run hash-password
 */
'use strict';
const readline = require('readline');
const bcrypt   = require('bcryptjs');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

// Hide typed characters (crude TTY approach — not perfect on all terminals)
function question(prompt) {
  return new Promise(resolve => {
    rl.question(prompt, (answer) => {
      resolve(answer);
    });
  });
}

(async () => {
  console.log('\n=== Remote Desktop — Password Hash Generator ===\n');

  const password = await question('Enter your admin password: ');
  if (!password || password.length < 8) {
    console.error('\n✗ Password must be at least 8 characters.\n');
    process.exit(1);
  }

  console.log('\nGenerating bcrypt hash (cost factor 12)…');
  const hash = await bcrypt.hash(password, 12);

  console.log('\n✓ Add this line to your .env file:\n');
  console.log(`PASSWORD_HASH=${hash}`);
  console.log('');
  rl.close();
})();
