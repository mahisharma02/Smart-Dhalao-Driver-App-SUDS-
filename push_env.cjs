const { spawn } = require('child_process');

const url = 'https://ayucatrmlenxbojnrnde.supabase.co';
const key = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF5dWNhdHJtbGVueGJvam5ybmRlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIwMzY3NDUsImV4cCI6MjA5NzYxMjc0NX0.y7oc8gGSHCSyE0AGF707HwkNJ6Ol66Ki5nF0-902u1k';

async function setEnv(appPath, name, value) {
  return new Promise((resolve, reject) => {
    console.log(`Setting ${name} for ${appPath}`);
    // First remove it
    const rm = spawn('npx.cmd', ['vercel', 'env', 'rm', name, 'production', '-y'], { cwd: appPath });
    rm.on('close', () => {
      // Then add it
      const add = spawn('npx.cmd', ['vercel', 'env', 'add', name, 'production'], { cwd: appPath });
      
      add.stdout.on('data', data => console.log(`[ADD STDOUT] ${data}`));
      add.stderr.on('data', data => console.log(`[ADD STDERR] ${data}`));
      
      // Write the value exactly, without any extra newlines, and close stdin
      add.stdin.write(value);
      add.stdin.end();

      add.on('close', code => {
        if (code === 0) resolve();
        else reject(new Error(`Failed to set ${name}`));
      });
    });
  });
}

async function run() {
  const apps = ['C:\\Users\\MAHI\\Downloads\\DRVR_app', 'C:\\Users\\MAHI\\Downloads\\DRVR_recruitment'];
  
  for (const app of apps) {
    try {
      await setEnv(app, 'VITE_SUPABASE_URL', url);
      await setEnv(app, 'VITE_SUPABASE_ANON_KEY', key);
    } catch (e) {
      console.error(e);
    }
  }
  console.log('DONE SETTING ENVS. Deploying...');
  
  const deploy1 = spawn('npx.cmd', ['vercel', '--prod', '-y'], { cwd: apps[0], stdio: 'inherit' });
  deploy1.on('close', () => {
    const deploy2 = spawn('npx.cmd', ['vercel', '--prod', '-y'], { cwd: apps[1], stdio: 'inherit' });
    deploy2.on('close', () => {
      console.log('ALL DONE!');
    });
  });
}

run();
