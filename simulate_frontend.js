import { createClient } from '@supabase/supabase-js'

const supabaseUrl = 'https://ayucatrmlenxbojnrnde.supabase.co'
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF5dWNhdHJtbGVueGJvam5ybmRlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIwMzY3NDUsImV4cCI6MjA5NzYxMjc0NX0.y7oc8gGSHCSyE0AGF707HwkNJ6Ol66Ki5nF0-902u1k'

const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
})

// We'll run the exact logic from useAuth.js concurrently!
let authStateListener;

function startUseAuthSimulator() {
  console.log('[useAuth Sim] Starting listener...');
  const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, sess) => {
    console.log(`[useAuth Sim] Event: ${event}, Session exists:`, !!sess);
    if (sess) {
      console.log(`[useAuth Sim] User role:`, sess.user?.user_metadata?.role);
    }
    
    if (sess && sess.user?.user_metadata?.role !== 'driver') {
      console.warn('[useAuth Sim] Role mismatch! Signing out automatically.');
      await supabase.auth.signOut()
    }
  });
  authStateListener = subscription;
}

async function testDriverLogin() {
  startUseAuthSimulator();

  console.log('\n⏳ Calling signInWithPassword...');
  // Using the credentials from the recent test-approval.js run
  const loginResult = await supabase.auth.signInWithPassword({
    email: 'jane_1782819557757@test.com', 
    password: process.env.SUDS_TEST_PASSWORD
  });
  console.log('signInWithPassword error:', loginResult.error);
  
  // Wait a tiny bit to simulate React re-render
  await new Promise(r => setTimeout(r, 50));

  console.log('\n⏳ Calling getSession()...');
  const sessionRes = await supabase.auth.getSession();
  console.log('getSession() exists:', !!sessionRes.data?.session);
  
  if (sessionRes.data?.session) {
    console.log('session role:', sessionRes.data.session.user?.user_metadata?.role);
  }

  console.log('\n⏳ Calling getUser()...');
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  console.log('getUser() error:', userError);
  console.log('getUser() user id:', user?.id);

  if (authStateListener) authStateListener.unsubscribe();
}

testDriverLogin()
