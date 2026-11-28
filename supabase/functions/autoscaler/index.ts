// =============================================================================
// autoscaler — queue-depth based scaling for the DigitalOcean worker pool (OPTIONAL)
// =============================================================================
//
// DigitalOcean autoscale pools scale on CPU / memory only. That works, but it's
// *reactive*: a droplet must be busy for a while before another one is added. A queue
// tells us about demand *before* the CPUs feel it — 40 people pressing Submit at the
// start of a contest is a backlog of 40 jobs one second later.
//
// So this function (invoked every minute by pg_cron, see docs/DEPLOYMENT.md):
//   1. reads the backlog with public.queue_stats()
//   2. computes how many droplets that backlog needs
//   3. raises/lowers the pool's `min_instances` floor via the DigitalOcean API.
// DigitalOcean's own CPU-based scaling still works on top of that floor.
//
// Why an Edge Function? It's scheduled glue code that holds a secret (the DO API
// token) and calls an external API — exactly what serverless is good at. It is NOT on
// the submission hot path, so cold starts don't matter.
//
// SAFETY: DRY_RUN defaults to "true" — it logs the decision and changes nothing.
// Validate the decisions against your own pool before setting DRY_RUN=false.
// =============================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';

const DO_API = 'https://api.digitalocean.com/v2';

function env(name: string, fallback?: string): string {
  const value = Deno.env.get(name) ?? fallback;
  if (value === undefined) throw new Error(`Missing env var ${name}`);
  return value;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body, null, 2), { status, headers: { 'content-type': 'application/json' } });
}

/** Pure decision function — easy to reason about (and to unit test). */
export function desiredFloor(opts: {
  queued: number;
  running: number;
  currentFloor: number;
  backlogPerDroplet: number;
  minDroplets: number;
  maxDroplets: number;
}): number {
  const backlog = opts.queued + opts.running;
  const needed = Math.ceil(backlog / opts.backlogPerDroplet);
  const target = Math.min(opts.maxDroplets, Math.max(opts.minDroplets, needed));
  // Scale out immediately, scale in one step at a time (avoids flapping when a burst ends).
  return target >= opts.currentFloor ? target : opts.currentFloor - 1;
}

interface AutoscalePool {
  id: string;
  name: string;
  config: {
    min_instances?: number;
    max_instances?: number;
    target_cpu_utilization?: number;
    target_memory_utilization?: number;
    cooldown_minutes?: number;
    target_number_instances?: number;
  };
  droplet_template: Record<string, unknown>;
  active_resources_count?: number;
}

async function doRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${DO_API}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${env('DO_API_TOKEN')}`, 'content-type': 'application/json', ...init.headers },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`DigitalOcean ${init.method ?? 'GET'} ${path} -> ${res.status}: ${text.slice(0, 500)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

Deno.serve(async req => {
  // Shared-secret auth: only our pg_cron job knows it.
  const secret = Deno.env.get('AUTOSCALER_SECRET');
  if (!secret || req.headers.get('x-autoscaler-secret') !== secret) {
    return json({ error: 'unauthorized' }, 401);
  }

  try {
    const dryRun = env('DRY_RUN', 'true') !== 'false';
    const minDroplets = Number(env('MIN_DROPLETS', '1'));
    const maxDroplets = Number(env('MAX_DROPLETS', '5'));
    // Roughly: jobs one droplet can clear within a minute or two (2 vCPU ≈ 2 slots,
    // ~5-10 s per submission => ~10 queued jobs per droplet is a reasonable start).
    const backlogPerDroplet = Number(env('BACKLOG_PER_DROPLET', '10'));

    // SERVICE_KEY lets you pass a new-style secret key (sb_secret_...) if your project has
    // disabled the legacy service_role JWT that Supabase injects by default.
    const serviceKey = Deno.env.get('SERVICE_KEY') ?? env('SUPABASE_SERVICE_ROLE_KEY');
    const supabase = createClient(env('SUPABASE_URL'), serviceKey, {
      auth: { persistSession: false },
    });
    const { data, error } = await supabase.rpc('queue_stats');
    if (error) throw new Error(`queue_stats failed: ${error.message}`);
    const stats = (data as Array<{ queued: number; running: number; oldest_queued_secs: number | null }>)[0] ?? {
      queued: 0,
      running: 0,
      oldest_queued_secs: null,
    };

    const poolId = Deno.env.get('DO_AUTOSCALE_POOL_ID');
    let pool: AutoscalePool | null = null;
    if (poolId && Deno.env.get('DO_API_TOKEN')) {
      pool = (await doRequest<{ autoscale_pool: AutoscalePool }>(`/droplets/autoscale/${poolId}`)).autoscale_pool;
      if (pool.config.target_number_instances !== undefined) {
        return json({ skipped: 'pool is fixed-size (target_number_instances); nothing to do', stats });
      }
    }

    const currentFloor = pool?.config.min_instances ?? minDroplets;
    const floor = desiredFloor({ queued: stats.queued, running: stats.running, currentFloor, backlogPerDroplet, minDroplets, maxDroplets });
    const decision = { stats, currentFloor, desiredFloor: floor, dryRun, poolConfigured: pool !== null };

    if (!pool || floor === currentFloor || dryRun) {
      console.log(JSON.stringify({ msg: 'autoscaler decision (no change applied)', ...decision }));
      return json(decision);
    }

    // PUT replaces the pool definition, so send back the existing template unchanged.
    await doRequest(`/droplets/autoscale/${pool.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        name: pool.name,
        config: {
          min_instances: floor,
          max_instances: Math.max(pool.config.max_instances ?? maxDroplets, floor),
          ...(pool.config.target_cpu_utilization !== undefined && { target_cpu_utilization: pool.config.target_cpu_utilization }),
          ...(pool.config.target_memory_utilization !== undefined && { target_memory_utilization: pool.config.target_memory_utilization }),
          ...(pool.config.cooldown_minutes !== undefined && { cooldown_minutes: pool.config.cooldown_minutes }),
        },
        droplet_template: pool.droplet_template,
      }),
    });

    console.log(JSON.stringify({ msg: 'autoscaler updated pool floor', ...decision }));
    return json({ ...decision, applied: true });
  } catch (err) {
    console.error(err);
    return json({ error: (err as Error).message }, 500);
  }
});
