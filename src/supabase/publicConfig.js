// Existing public client configuration used by the Android build.
// This is the anon (browser) key, NEVER a service-role or secret key.
// Vercel/local VITE_* environment variables override this pair.
export const publicSupabaseConfig = Object.freeze({
  url: "https://ayucatrmlenxbojnrnde.supabase.co",
  key: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF5dWNhdHJtbGVueGJvam5ybmRlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIwMzY3NDUsImV4cCI6MjA5NzYxMjc0NX0.y7oc8gGSHCSyE0AGF707HwkNJ6Ol66Ki5nF0-902u1k",
})
