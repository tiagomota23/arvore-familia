// Configuração pública do Supabase (a chave "anon" é pública; os dados só saem para quem a RLS autoriza).
window.ARVORE_CONFIG = {
  SUPABASE_URL: 'https://khuybebmdnzttexjdngf.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtodXliZWJtZG56dHRleGpkbmdmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ4NTkwNzUsImV4cCI6MjExMDQzNTA3NX0.VxFIkIGAD2U_23-RsnQ0G6V3vJ6-TGGPep0Bnf5sEjU',
  // chave PÚBLICA VAPID dos avisos Web Push (pública por natureza; a privada só nos segredos do Supabase). Ver README «Avisos (Web Push)».
  VAPID_PUBLIC_KEY: 'BPpwEzkT3s72al3GmMv_BW0_0tzFs4NkqoJ9c2z2akpSl8h9dNp1TyyKzbMtUO-tWZPffiQsxS93kYy6QgWZgdQ',
};
