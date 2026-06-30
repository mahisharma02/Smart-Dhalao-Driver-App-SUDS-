import { createClient } from '@supabase/supabase-js'

const url = 'https://ayucatrmlenxbojnrnde.supabase.co';
const serviceKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4MjAzNjc0NSwiZXhwIjoyMDk3NjEyNzQ1fQ.jMvFvj9aB26a9B84QeA72wF5zE4f8E6h0V8J6x2T9vY';
const supabaseAdmin = createClient(url, serviceKey);

async function run() {
  const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
    email: `nulltest_${Date.now()}@test.com`,
    password: 'password123',
    email_confirm: true,
    user_metadata: { role: 'driver', full_name: null }
  });
  console.log('Error:', authError);
  console.log('User metadata:', authData?.user?.user_metadata);
}

run();
