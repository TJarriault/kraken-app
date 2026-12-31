import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { emitKeypressEvents } from 'node:readline';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);

function readHidden(prompt) {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    if (!input.isTTY || typeof input.setRawMode !== 'function') {
      reject(new Error('Run this command in an interactive terminal.'));
      return;
    }

    emitKeypressEvents(input);
    input.setRawMode(true);
    input.resume();
    process.stdout.write(prompt);
    let value = '';

    const cleanup = () => {
      input.off('keypress', onKeypress);
      input.setRawMode(false);
      input.pause();
      process.stdout.write('\n');
    };

    const onKeypress = (character, key) => {
      if (key.ctrl && key.name === 'c') {
        cleanup();
        reject(new Error('Cancelled.'));
      } else if (key.name === 'return' || key.name === 'enter') {
        cleanup();
        resolve(value);
      } else if (key.name === 'backspace') {
        value = value.slice(0, -1);
      } else if (character && !key.ctrl && !key.meta) {
        value += character;
      }
    };

    input.on('keypress', onKeypress);
  });
}

try {
  const password = await readHidden('Local app password (min. 14 chars): ');
  const confirmation = await readHidden('Confirm password: ');
  if (password.length < 14) {
    throw new Error('Password must be at least 14 characters long.');
  }
  if (password !== confirmation) {
    throw new Error('Passwords do not match.');
  }

  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64, {
    N: 32_768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  console.log(`APP_PASSWORD_HASH=scrypt-v1:${salt.toString('base64url')}:${Buffer.from(key).toString('base64url')}`);
} catch (error) {
  const message = error instanceof Error ? error.message : 'Password setup failed.';
  console.error(message);
  process.exitCode = 1;
}
