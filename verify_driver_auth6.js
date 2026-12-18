import { createClient } from '@supabase/supabase-js'

const url = 'https://ayucatrmlenxbojnrnde.supabase.co';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabaseAdmin = createClient(url, serviceKey);

async function run() {
  const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
    email: `nulltest_${Date.now()}@test.com`,
    password: process.env.SUDS_TEST_PASSWORD,
    email_confirm: true,
    user_metadata: { role: 'driver', full_name: null }
  });
  console.log('Error:', authError);
  console.log('User metadata:', authData?.user?.user_metadata);
}

run();
