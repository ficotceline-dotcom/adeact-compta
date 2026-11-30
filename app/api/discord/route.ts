import { NextRequest, NextResponse } from 'next/server'

/**
 * Proxy sécurisé pour les notifications Discord.
 * Les URLs webhook sont uniquement dans les variables d'environnement serveur
 * (sans NEXT_PUBLIC_) et ne sont jamais exposées au navigateur.
 */

const WEBHOOKS: Record<string, string | undefined> = {
  'prepa-decors': process.env.DISCORD_WEBHOOK_PREPA_DECORS,
  'maj-budget':   process.env.DISCORD_WEBHOOK_MAJ_BUDGET,
  'remboursement': process.env.DISCORD_WEBHOOK_REMBOURSEMENT,
}

/**
 * Canaux Discord associés à chaque budget (par ID Supabase).
 * TITANIC → prepa-decors + maj-budget
 * Autres  → maj-budget uniquement
 */
const BUDGET_CHANNELS: Record<string, string[]> = {
  'a44532f2-5910-4985-a4f4-d92010d79326': ['prepa-decors', 'maj-budget'], // TITANIC
  '89c79de1-f1a1-41c1-a173-a6ae572cfc90': ['maj-budget'],                  // Salem
  'ac874a35-a348-4eb9-a08a-4731aef704d1': ['maj-budget'],                  // Edgar et sa bonne
  'd9554c0e-4f39-4027-8519-800b66966601': ['maj-budget'],                  // Théâtre Ambulant Chopalovitch
  'dfa9458d-0214-40b6-8fc7-38925481140f': ['maj-budget'],                  // Cellule de Crise
  'c2c500b1-dfca-4b5d-9539-ff246a50670b': ['maj-budget'],                  // Panique au Théâtre
}

async function sendToWebhook(url: string, payload: object) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  let body: unknown = null
  try { body = await res.json() } catch { body = await res.text().catch(() => null) }
  console.log(`[discord] status=${res.status} body=${JSON.stringify(body)} url_prefix=${url.substring(0, 60)}`)
  return { ok: res.ok, status: res.status, body }
}

// GET /api/discord → debug : indique quels webhooks sont configurés (sans exposer les URLs)
export async function GET() {
  return NextResponse.json({
    configured: Object.fromEntries(
      Object.entries(WEBHOOKS).map(([k, v]) => [k, !!v])
    ),
  })
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  const { channel, budgetId, payload } = body as {
    channel?: string
    budgetId?: string
    payload: object
  }

  if (!payload) {
    return NextResponse.json({ error: 'payload requis' }, { status: 400 })
  }

  // Résolution des canaux cibles
  const targetChannels: string[] = channel
    ? [channel]
    : (BUDGET_CHANNELS[budgetId ?? ''] ?? [])

  if (targetChannels.length === 0) {
    // Budget non configuré → on ignore silencieusement
    return NextResponse.json({ ok: true, results: [] })
  }

  const results = await Promise.all(
    targetChannels.map(async (ch) => {
      const url = WEBHOOKS[ch]
      if (!url) return { channel: ch, ok: false, error: 'webhook non configuré' }
      try {
        return { channel: ch, ...(await sendToWebhook(url, payload)) }
      } catch (e) {
        return { channel: ch, ok: false, error: String(e) }
      }
    })
  )

  const allOk = results.every((r) => r.ok)
  return NextResponse.json({ results, ok: allOk }, { status: allOk ? 200 : 207 })
}
