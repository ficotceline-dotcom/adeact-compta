'use client'

import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'

type Row = {
  full_name: string
  budget: string | null
  paid_cents: number
  due_cents: number
}

type BudgetInfo = { name: string; ordre: number; is_archived: boolean }

// Cotisation annuelle standard, utilisée quand aucun montant dû n'est renseigné
const DEFAULT_DUE_CENTS = 20000

function euros(cents: number) {
  return (cents / 100).toFixed(2) + ' €'
}

function normName(s: string) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(' ')
}

export default function MembersPage() {
  const [rows, setRows] = useState<Row[]>([])
  const [budgets, setBudgets] = useState<BudgetInfo[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    load()
  }, [])

  async function load() {
    const [{ data, error }, { data: b }] = await Promise.all([
      supabase.rpc('members_public_view'),
      supabase.from('budgets').select('name,ordre,is_archived'),
    ])

    if (error) {
      console.error(error)
      alert('Erreur chargement membres')
      return
    }

    setRows((data ?? []) as Row[])
    setBudgets((b ?? []) as BudgetInfo[])
    setLoading(false)
  }

  const groups = useMemo(() => {
    const budgetByName = new Map(budgets.map((b) => [b.name, b]))

    // Une personne cotise une seule fois : on retient le total payé le plus élevé
    // parmi toutes ses lignes (toutes productions confondues).
    const paidByPerson = new Map<string, number>()
    const dueByPerson = new Map<string, number>()
    for (const r of rows) {
      const k = normName(r.full_name)
      paidByPerson.set(k, Math.max(paidByPerson.get(k) ?? 0, r.paid_cents))
      dueByPerson.set(k, Math.max(dueByPerson.get(k) ?? 0, r.due_cents))
    }

    const byBudget = new Map<string, { name: string; paid: number; due: number }[]>()
    for (const r of rows) {
      const bName = r.budget ?? 'Sans production'
      // On masque les productions archivées (spectacles terminés)
      if (budgetByName.get(bName)?.is_archived) continue

      const k = normName(r.full_name)
      const due = Math.max(dueByPerson.get(k) ?? 0, DEFAULT_DUE_CENTS)
      const list = byBudget.get(bName) ?? []
      if (!list.some((x) => normName(x.name) === k)) {
        list.push({ name: r.full_name, paid: paidByPerson.get(k) ?? 0, due })
      }
      byBudget.set(bName, list)
    }

    return Array.from(byBudget.entries())
      .map(([budget, people]) => ({
        budget,
        ordre: budgetByName.get(budget)?.ordre ?? 999,
        people: people.sort((a, b) => {
          const au = a.paid < a.due ? 0 : 1
          const bu = b.paid < b.due ? 0 : 1
          return au - bu || a.name.localeCompare(b.name)
        }),
      }))
      .sort((a, b) => a.ordre - b.ordre || a.budget.localeCompare(b.budget))
  }, [rows, budgets])

  if (loading) {
    return <main style={{ padding: 30 }}>Chargement…</main>
  }

  return (
    <main style={{ padding: 30, fontFamily: 'system-ui' }}>
      <h1 style={{ fontSize: 28, fontWeight: 900 }}>Membres – Suivi cotisations</h1>

      {groups.map((g) => {
        const missing = g.people.filter((p) => p.paid < p.due).length
        return (
          <section key={g.budget} style={{ marginTop: 28 }}>
            <h2 style={{ fontSize: 20, fontWeight: 800 }}>
              {g.budget}{' '}
              <span style={{ fontSize: 14, fontWeight: 600, color: missing ? '#c62828' : '#0a7a2f' }}>
                {missing ? `${missing} cotisation(s) en attente sur ${g.people.length}` : `${g.people.length} à jour`}
              </span>
            </h2>

            <table style={{ marginTop: 8, borderCollapse: 'collapse', width: '100%' }}>
              <thead>
                <tr>
                  <th style={th}>Nom</th>
                  <th style={th}>Montant payé</th>
                  <th style={th}>Reste à payer</th>
                </tr>
              </thead>
              <tbody>
                {g.people.map((p) => {
                  const ok = p.paid >= p.due
                  return (
                    <tr key={p.name} style={{ background: ok ? undefined : '#fdecea' }}>
                      <td style={td}>{p.name}</td>
                      <td style={{ ...td, fontWeight: 700, color: ok ? '#0a7a2f' : '#c62828' }}>
                        {euros(p.paid)}
                      </td>
                      <td style={{ ...td, fontWeight: 700, color: ok ? '#0a7a2f' : '#c62828' }}>
                        {ok ? '—' : euros(p.due - p.paid)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </section>
        )
      })}
    </main>
  )
}

const th = {
  textAlign: 'left' as const,
  padding: '10px',
  borderBottom: '2px solid #ddd',
}

const td = {
  padding: '10px',
  borderBottom: '1px solid #eee',
}
