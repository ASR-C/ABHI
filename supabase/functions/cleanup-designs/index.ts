// Scheduled & admin-invocable cleanup for abandoned customer design uploads.
// Finds design_files older than retention threshold (default 7 days) unreferenced by
// cart_items or order_items, deletes them from storage, and stamps deleted_at.

import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import { timingSafeEqual } from '../_shared/razorpay.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      return json({ error: 'Unauthorized' }, 401);
    }
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      return json({ error: 'Unauthorized' }, 401);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const cronSecret = Deno.env.get('CLEANUP_CRON_SECRET');

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

    let authorized = timingSafeEqual(token, supabaseServiceKey);
    if (!authorized && cronSecret) {
      authorized = timingSafeEqual(token, cronSecret);
    }
    if (!authorized) {
      const supabaseAnon = createClient(supabaseUrl, supabaseAnonKey);
      const { data: userData } = await supabaseAnon.auth.getUser(token);
      if (userData?.user) {
        const { data: profile } = await supabaseAdmin
          .from('profiles')
          .select('is_admin')
          .eq('id', userData.user.id)
          .maybeSingle();
        authorized = Boolean(profile?.is_admin);
      }
    }

    if (!authorized) {
      return json({ error: 'Forbidden' }, 403);
    }

    const { data: staleRows, error: findErr } = await supabaseAdmin.rpc(
      'find_stale_orphaned_design_files',
      { p_older_than: '7 days' }
    );
    if (findErr) {
      console.error('Failed to find orphaned design files', findErr);
      return json({ error: 'Cleanup query failed' }, 500);
    }

    const paths = ((staleRows ?? []) as Array<{ object_path: string }>).map((r) => r.object_path);
    if (paths.length === 0) {
      return json({ cleaned: 0 });
    }

    const { error: removeErr } = await supabaseAdmin.storage.from('design-uploads').remove(paths);
    if (removeErr) {
      console.error('Failed to remove stale design files from storage', removeErr);
      return json({ error: 'Storage removal failed' }, 500);
    }

    const { data: markedCount, error: markErr } = await supabaseAdmin.rpc(
      'mark_design_files_deleted',
      { p_object_paths: paths }
    );
    if (markErr) {
      console.error('Failed to mark design files deleted', markErr);
      return json({ error: 'Failed to update design_files metadata' }, 500);
    }

    return json({ cleaned: markedCount ?? paths.length });
  } catch (err) {
    console.error('cleanup-designs error', err);
    return json({ error: 'Internal server error' }, 500);
  }
});
