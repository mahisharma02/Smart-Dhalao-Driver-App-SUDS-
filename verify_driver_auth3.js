import { createClient } from '@supabase/supabase-js'

const url = 'https://ayucatrmlenxbojnrnde.supabase.co';
const anonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF5dWNhdHJtbGVueGJvam5ybmRlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIwMzY3NDUsImV4cCI6MjA5NzYxMjc0NX0.y7oc8gGSHCSyE0AGF707HwkNJ6Ol66Ki5nF0-902u1k';
const supabase = createClient(url, anonKey);

async function run() {
  const { data, error } = await supabase.from('drivers').select('*').eq('email', 'jane_1782819557757@test.com');
  console.log('Error:', error);
  console.log('Data:', data);
}

run();
