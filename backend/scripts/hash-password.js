// Utility: generate a bcrypt hash for seeding or manual account creation.
//   node scripts/hash-password.js 'SomePassword123!'
import bcrypt from 'bcryptjs';

const plaintext = process.argv[2];
if (!plaintext) {
  console.error("usage: node scripts/hash-password.js '<password>'");
  process.exit(1);
}
console.log(bcrypt.hashSync(plaintext, 12));
