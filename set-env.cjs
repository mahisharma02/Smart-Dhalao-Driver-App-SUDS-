const { execSync } = require('child_process');

const url = 'https://ayucatrmlenxbojnrnde.supabase.co';
const key = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF5dWNhdHJtbGVueGJvam5ybmRlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIwMzY3NDUsImV4cCI6MjA5NzYxMjc0NX0.y7oc8gGSHCSyE0AGF707HwkNJ6Ol66Ki5nF0-902u1k';

const apps = ['C:\\Users\\MAHI\\Downloads\\DRVR_app', 'C:\\Users\\MAHI\\Downloads\\DRVR_recruitment'];

for (const app of apps) {
  console.log(`Setting env vars for ${app}...`);
  try {
    execSync('npx vercel env rm VITE_SUPABASE_URL production -y', { cwd: app, stdio: 'ignore' });
  } catch(e) {}
  try {
    execSync('npx vercel env rm VITE_SUPABASE_ANON_KEY production -y', { cwd: app, stdio: 'ignore' });
  } catch(e) {}

  execSync(`node -e "process.stdout.write('${url}')" | npx vercel env add VITE_SUPABASE_URL production`, { cwd: app, stdio: 'inherit' });
  execSync(`node -e "process.stdout.write('${key}')" | npx vercel env add VITE_SUPABASE_ANON_KEY production`, { cwd: app, stdio: 'inherit' });
}

console.log('Deploying both apps...');
execSync('npx vercel --prod -y', { cwd: apps[0], stdio: 'inherit' });
execSync('npx vercel --prod -y', { cwd: apps[1], stdio: 'inherit' });
console.log('DONE!');
