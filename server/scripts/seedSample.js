/**
 * Adds the sample data from scripts/sampleData.js to the database in MONGO_URI (server/.env).
 *
 *   npm run seed:sample --prefix server            local database: runs straight away
 *   npm run seed:sample --prefix server -- --yes   any other database (e.g. the team's Atlas): needs --yes
 *
 * Safe to run again: only missing records are created. Nothing is deleted or changed.
 * Every sample account uses the password Password123!
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { SAMPLE_PASSWORD, seedSample } from './sampleData.js';

const uri = process.env.MONGO_URI;
if (!uri) {
  console.error('MONGO_URI is missing. Copy server/.env.example to server/.env.');
  process.exit(1);
}

const host = uri.replace(/^mongodb(\+srv)?:\/\/([^@]*@)?/, '').split(/[/?]/)[0];
const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
if (!isLocal && !process.argv.includes('--yes')) {
  console.log(`MONGO_URI points at ${host}, which is not a local database.`);
  console.log('Sample data would be added there for everyone using it. To go ahead, run again with --yes:');
  console.log('  npm run seed:sample --prefix server -- --yes');
  process.exit(0);
}

await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
try {
  console.log(`Seeding ${host}…`);
  await seedSample();
  console.log(`Sample accounts use the password ${SAMPLE_PASSWORD} (e.g. lena@sample.com, alex.mod@sample.com).`);
} finally {
  await mongoose.disconnect();
}
