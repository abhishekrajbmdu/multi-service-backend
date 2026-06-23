/**
 * One-time script to create (or update) the first admin user.
 *
 * Usage:
 *   node scripts/create-admin.js --email=admin@example.com --name="Admin Name"
 *
 * The script upserts the user so it's safe to run multiple times.
 */

require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const mongoose = require('mongoose');

const args = Object.fromEntries(
  process.argv.slice(2)
    .filter((a) => a.startsWith('--'))
    .map((a) => {
      const [key, ...val] = a.slice(2).split('=');
      return [key, val.join('=')];
    })
);

const email = args.email;
const name = args.name || 'Admin';

if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
  console.error('Usage: node scripts/create-admin.js --email=admin@example.com [--name="Admin Name"]');
  process.exit(1);
}

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('Connected to MongoDB:', process.env.MONGODB_URI);

  const User = require('../src/modules/auth/auth.model');

  const existing = await User.findOne({ email: email.toLowerCase() });

  if (existing) {
    existing.role = 'admin';
    existing.name = name;
    existing.isProfileComplete = true;
    await existing.save();
    console.log(`✅ Existing user updated to admin role: ${email}`);
  } else {
    const placeholder = `9${String(Date.now()).slice(-9)}`;
    await User.create({
      email: email.toLowerCase(),
      name,
      role: 'admin',
      phone: placeholder,
      isProfileComplete: true,
    });
    console.log(`✅ Admin user created: ${email}`);
  }

  await mongoose.disconnect();
  console.log('Done.');
})().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
