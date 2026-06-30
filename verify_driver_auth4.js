import { createClient } from '@supabase/supabase-js'

const url = 'https://ayucatrmlenxbojnrnde.supabase.co';
const serviceKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF5dWNhdHJtbGVueGJvam5ybmRlIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4MjAzNjc0NSwiZXhwIjoyMDk3NjEyNzQ1fQ.jMvFvj9aB26a9B84QeA72wF5zE4f8E6h0V8J6x2T9vY';
const supabaseAdmin = createClient(url, serviceKey);

async function run() {
  const { data, error } = await supabaseAdmin.from('drivers').select('*').eq('email', 'jane_1782819557757@test.com');
  console.log('Error:', error);
  console.log('Data (bypassing RLS):', data);
}

run();
