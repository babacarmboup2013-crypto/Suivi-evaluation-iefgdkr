import { RUBRICS, SUBJECTS, TESTS, rubricKeysForTest, rubricsForTest, testMax } from './constants'
import { clamp, num, pct } from './utils'

export const schoolById = (db, id) => db.schools.find((s) => s.id === id)

export function visibleSchools(db, session) {
  if (!session) return []
  if (session.role === 'director' || session.role === 'operator') {
    const sid = session.schoolId || session.scope
    return db.schools.filter((s) => s.id === sid)
  }
  if (session.role === 'admin') {
    // Multi-districts (modèle actuel) ; repli sur l'ancien champ « scope ».
    const districts = Array.isArray(session.districts) && session.districts.length
      ? session.districts
      : (() => {
        const scope = String(session.scope || '')
        if (scope.startsWith('district:')) return [scope.slice(9)]
        if (scope.startsWith('zone:')) return [scope.slice(5)]
        return []
      })()
    if (districts.length) {
      return db.schools.filter((s) => districts.includes(s.district ?? s.zone))
    }
    const scope = String(session.scope || '')
    if (scope && scope !== 'all' && !scope.includes(':')) {
      // Ancien compte limité à une seule école.
      return db.schools.filter((s) => s.id === scope)
    }
  }
  return db.schools.slice()
}

export const studentsOf = (db, sid) => (db.students[sid] || []).slice()

export function testData(db, sid, month, test) {
  return (((db.grades[sid] || {})[month] || {})[test] || {})
}

export function isLocked(db, sid, month, test) {
  return Boolean(((db.locks[sid] || {})[month] || {})[test])
}

export function recStatus(rec, test = 'S4') {
  if (!rec) return 'todo'
  if (rec.absent) return 'absent'
  const keys = rubricKeysForTest(test)
  const filled = keys.filter((k) => {
    const v = rec.vals?.[k]
    return v !== undefined && v !== null && v !== ''
  }).length
  if (filled === 0) return 'todo'
  if (filled < keys.length) return 'partial'
  return 'done'
}

export function recScore(rec, test = 'S4') {
  let score = 0
  let complete = true
  const keys = rubricKeysForTest(test)
  keys.forEach((k) => {
    const r = RUBRICS.find((x) => x.k === k)
    const v = rec?.vals?.[k]
    if (v === undefined || v === null || v === '') complete = false
    else score += clamp(num(v), 0, r.max)
  })
  return { score, pct: pct(score, testMax(test)), complete }
}

export function recMastery(db, rec, test = 'S4') {
  const score = recScore(rec, test)
  const rub = rubricKeysForTest(test).map((k) => {
    const v = rec?.vals?.[k]
    if (v === undefined || v === null || v === '') return null
    return num(v) >= db.thresholds[k]
  })
  const threshold = test === 'S4' ? db.totalThreshold : testMax(test) / 2
  return { rub, total: score.score >= threshold }
}

export function band(db, value) {
  const b = db.bands
  if (value >= b.max) return { label: 'Maîtrise Maximale', cls: 'ok' }
  if (value >= b.sat) return { label: 'Maîtrise Satisfaisante', cls: 'info' }
  if (value >= b.mini) return { label: 'Maîtrise Minimale', cls: 'warn' }
  return { label: 'Non Maîtrisé', cls: 'danger' }
}

export function testStats(db, sid, month, test) {
  const students = studentsOf(db, sid)
  const data = testData(db, sid, month, test)
  const out = {
    todo: 0, partial: 0, done: 0, absent: 0,
    total: students.length, scoreSum: 0, scored: 0, avg: 0,
  }
  students.forEach((student) => {
    const rec = data[student.id]
    out[recStatus(rec, test)] += 1
    const score = recScore(rec, test)
    if (score.complete && !rec?.absent) {
      out.scoreSum += score.score
      out.scored += 1
    }
  })
  out.avg = out.scored ? Math.round((out.scoreSum / out.scored / testMax(test)) * 100) : 0
  return out
}

export function genderCounts(students) {
  const out = { M: 0, F: 0, other: 0, total: students.length }
  students.forEach((s) => {
    const g = String(s.genre || '').toUpperCase()
    if (g === 'M') out.M += 1
    else if (g === 'F') out.F += 1
    else out.other += 1
  })
  return out
}

export function genderPerf(db, students, sid, month, test) {
  const data = testData(db, sid, month, test)
  const base = {
    M: { n: 0, scored: 0, sum: 0, avg: 0 },
    F: { n: 0, scored: 0, sum: 0, avg: 0 },
    other: { n: 0, scored: 0, sum: 0, avg: 0 },
  }
  students.forEach((st) => {
    const g = String(st.genre || '').toUpperCase()
    const k = g === 'M' ? 'M' : g === 'F' ? 'F' : 'other'
    base[k].n += 1
    const rec = data[st.id]
    const score = recScore(rec, test)
    if (score.complete && !rec?.absent) {
      base[k].scored += 1
      base[k].sum += score.score
    }
  })
  ;['M', 'F', 'other'].forEach((k) => {
    base[k].avg = base[k].scored ? Math.round((base[k].sum / base[k].scored / testMax(test)) * 100) : 0
  })
  return base
}

export function globalGenderStats(db, schools, month, test = null) {
  const tests = test ? [test] : TESTS.map((t) => t.k)
  const base = {
    M: { n: 0, scored: 0, pctSum: 0, avg: 0 },
    F: { n: 0, scored: 0, pctSum: 0, avg: 0 },
    other: { n: 0, scored: 0, pctSum: 0, avg: 0 },
  }
  schools.forEach((school) => {
    const sts = studentsOf(db, school.id)
    tests.forEach((tk) => {
      const gp = genderPerf(db, sts, school.id, month, tk)
      ;['M', 'F', 'other'].forEach((k) => {
        base[k].n += gp[k].n
        base[k].scored += gp[k].scored
        // Moyenne pondérée par le nombre de copies de chaque test.
        base[k].pctSum += gp[k].avg * gp[k].scored
      })
    })
  })
  ;['M', 'F', 'other'].forEach((k) => {
    base[k].avg = base[k].scored ? Math.round(base[k].pctSum / base[k].scored) : 0
  })
  return base
}

// Agrégat consolidé (saisies + performance + maîtrise) pour un test donné,
// ou pour l'ensemble des tests du mois quand `test` est null.
export function aggregateStats(db, schools, month, test = null) {
  const tests = test ? [test] : TESTS.map((t) => t.k)
  const out = {
    todo: 0, partial: 0, done: 0, absent: 0, total: 0,
    scoreSum: 0, scored: 0, pctSum: 0, avg: 0, mastered: 0, masteryRate: 0,
  }
  schools.forEach((school) => {
    const students = studentsOf(db, school.id)
    tests.forEach((tk) => {
      const c = testStats(db, school.id, month, tk)
      out.todo += c.todo
      out.partial += c.partial
      out.done += c.done
      out.absent += c.absent
      out.total += c.total
      out.scoreSum += c.scoreSum
      out.scored += c.scored
      out.pctSum += c.avg * c.scored
      const data = testData(db, school.id, month, tk)
      students.forEach((student) => {
        const rec = data[student.id]
        const score = recScore(rec, tk)
        if (score.complete && !rec?.absent && recMastery(db, rec, tk).total) out.mastered += 1
      })
    })
  })
  out.avg = out.scored ? Math.round(out.pctSum / out.scored) : 0
  out.masteryRate = out.scored ? Math.round((out.mastered / out.scored) * 100) : 0
  return out
}

export function globalStats(db, schools, month) {
  const out = {
    schools: schools.length, students: 0, todo: 0, partial: 0,
    done: 0, absent: 0, scored: 0, scoreSum: 0, avg: 0,
    gender: { M: 0, F: 0, other: 0 },
  }
  schools.forEach((school) => {
    const sts = studentsOf(db, school.id)
    out.students += sts.length
    const gc = genderCounts(sts)
    out.gender.M += gc.M; out.gender.F += gc.F; out.gender.other += gc.other
    TESTS.forEach((t) => {
      const c = testStats(db, school.id, month, t.k)
      out.todo += c.todo
      out.partial += c.partial
      out.done += c.done
      out.absent += c.absent
      out.scored += c.scored
      out.scoreSum += c.scoreSum
    })
  })
  out.avg = out.scored
    ? Math.round((out.scoreSum / out.scored / TESTS.reduce((s, t) => s + testMax(t.k), 0)) * 100)
    : 0
  return out
}

export function schoolMonthAvg(db, sid, month) {
  const averages = TESTS
    .map((t) => testStats(db, sid, month, t.k))
    .filter((c) => c.scored)
    .map((c) => c.avg)
  return averages.length
    ? Math.round(averages.reduce((a, b) => a + b, 0) / averages.length)
    : 0
}

export function rubricAverages(db, sid, month, test) {
  const students = studentsOf(db, sid)
  const data = testData(db, sid, month, test)
  const out = {}
  rubricsForTest(test).forEach((r) => {
    let sum = 0
    let n = 0
    students.forEach((student) => {
      const v = data[student.id]?.vals?.[r.k]
      if (v !== undefined && v !== null && v !== '') {
        sum += clamp(num(v), 0, r.max)
        n += 1
      }
    })
    out[r.k] = { avg: n ? Math.round((sum / n / r.max) * 100) : 0, n }
  })
  return out
}

export const RUBRIC_REMEDIATION = {
  lcR: 'Révision guidée des notions de langue : vocabulaire, grammaire et lecture de consignes ; fiches courtes avec correction immédiate.',
  lcC: 'Ateliers d’expression écrite/orale : produire un texte court, appliquer les règles étudiées, puis auto-correction avec grille simple.',
  maR: 'Reprise des faits et procédures mathématiques : calcul mental, tables, opérations et exercices d’application ciblés.',
  maC: 'Résolution de problèmes guidés : lire l’énoncé, repérer les données, choisir l’opération, vérifier le résultat.',
  dmR: 'Rappels des savoirs Découverte du Monde : cartes/notions clés, questions courtes de rappel, support visuel.',
  dmC: 'Activités d’application DM : observer, classer, expliquer un phénomène simple à partir d’un document ou d’une situation.',
  ddR: 'Renforcement des connaissances EDD : développement durable, citoyenneté, règles de vie et vocabulaire civique.',
  ddC: 'Mises en situation EDD : études de cas, jeux de rôle sur les pratiques durables, justification orale ou écrite d’un choix.',
}

export function studentRemediation(db, rec, test = 'S4') {
  if (!rec) return [{ type: 'missing', text: `Aucune saisie : faire passer l’évaluation et compléter les ${rubricKeysForTest(test).length} rubriques.` }]
  if (rec.absent) return [{ type: 'absent', text: 'Élève absent : programmer une session de rattrapage et saisir les notes.' }]
  const items = []
  rubricsForTest(test).forEach((r) => {
    const v = rec.vals?.[r.k]
    if (v === undefined || v === null || v === '') {
      items.push({ type: 'missing', rubric: r, text: `${r.short} non saisi : compléter la note pour évaluer la maîtrise.` })
      return
    }
    const val = Number(v)
    if (val < db.thresholds[r.k]) {
      const gap = db.thresholds[r.k] - val
      items.push({
        type: 'remediation',
        rubric: r,
        gap,
        text: `${r.short} : ${val}/${r.max} (seuil ${db.thresholds[r.k]}, écart ${gap} pt${gap > 1 ? 's' : ''}). ${RUBRIC_REMEDIATION[r.k]}`,
      })
    }
  })
  if (!items.length) items.push({ type: 'ok', text: 'Tous les seuils sont atteints. Consolider par des exercices d’approfondissement et du tutorat entre pairs.' })
  return items
}

export function schoolTestSolutions(db, sid, month, test) {
  const students = studentsOf(db, sid)
  const data = testData(db, sid, month, test)
  const stats = testStats(db, sid, month, test)
  const actions = []
  if (!students.length) return ['Ajouter la liste des élèves avant l’analyse.']
  if (stats.done === 0 && stats.partial === 0 && stats.absent === 0) return ['Aucune note saisie pour ce test.']
  if (stats.partial > 0) actions.push(`${stats.partial} copie(s) partielle(s) : compléter toutes les rubriques du test pour fiabiliser l’analyse.`)
  if (stats.absent > 0) actions.push(`${stats.absent} élève(s) absent(s) : organiser un rattrapage et saisir les résultats.`)

  const weakRubrics = rubricsForTest(test).map((r) => {
    let below = 0, n = 0, sum = 0
    students.forEach((st) => {
      const v = data[st.id]?.vals?.[r.k]
      if (v !== undefined && v !== null && v !== '' && !data[st.id]?.absent) {
        n += 1; sum += Number(v)
        if (Number(v) < db.thresholds[r.k]) below += 1
      }
    })
    return { r, below, n, avg: n ? Math.round((sum / n / r.max) * 100) : 0 }
  }).filter((x) => x.n > 0 && x.below > 0).sort((a, b) => b.below - a.below || a.avg - b.avg)

  weakRubrics.slice(0, 3).forEach(({ r, below, n, avg }) => {
    actions.push(`${r.short} : ${below}/${n} élève(s) sous seuil (moyenne ${avg}%). Action : ${RUBRIC_REMEDIATION[r.k]}`)
  })

  const need = students.filter((st) => {
    const rec = data[st.id]
    if (!rec || rec.absent) return true
    const m = recMastery(db, rec, test)
    return !m.total
  })
  if (need.length) actions.push(`${need.length} élève(s) à remédier : constituer un groupe de besoin, séances courtes 2x/semaine, suivi sur 2 semaines.`)
  if (stats.avg >= 70) actions.push(`Moyenne de classe satisfaisante (${stats.avg}%) : maintenir le rythme et proposer des activités d’approfondissement.`)
  if (!actions.length) actions.push('Aucune difficulté majeure détectée. Poursuivre les renforcements différenciés.')
  return actions
}

export function remediation(db, sid, month) {
  const reference = TESTS.map((t) => t.k).find((k) => testStats(db, sid, month, k).scored) || 'S4'
  const data = testData(db, sid, month, reference)
  return studentsOf(db, sid).filter((student) => {
    const rec = data[student.id]
    if (!rec || rec.absent) return true
    const mastery = recMastery(db, rec, reference)
    return !mastery.total || mastery.rub.filter((x) => x === false).length >= 2
  })
}

export function diagnose(db, sid, month) {
  const students = studentsOf(db, sid)
  const gt = testStats(db, sid, month, 'S4')
  const hebdo = [1, 2, 3].map((i) => testStats(db, sid, month, `S${i}`))
  const reference = 'S4'
  const ra = rubricAverages(db, sid, month, reference)
  const weakest = RUBRICS.slice().sort((a, b) => ra[a.k].avg - ra[b.k].avg).slice(0, 3)
  const acts = []
  const strengths = []

  if (!students.length) {
    acts.push('Créer d’abord la liste des élèves CM2 de l’école.')
  } else {
    if (gt.done === 0) {
      acts.push('Aucun Grand Test complètement noté : finaliser la saisie des 8 rubriques pour chaque élève.')
    } else {
      const rate = Math.round((gt.done / students.length) * 100)
      if (rate < 80) acts.push(`Taux de saisie du Grand Test à ${rate} % : compléter les dossiers partiels avant l’analyse.`)
    }
    if (gt.absent > 0) {
      acts.push(`${gt.absent} élève(s) absent(s) au Grand Test : organiser une session de rattrapage et ressaisir leurs notes.`)
    }
    if (gt.avg && gt.avg < 50) {
      acts.push('Moyenne générale au Grand Test inférieure au seuil de 50 % : mettre en place un plan de remédiation ciblé.')
    } else if (gt.avg >= 70) {
      strengths.push(`Moyenne générale satisfaisante au Grand Test (${gt.avg} %).`)
    }
    weakest.forEach((r) => {
      if (ra[r.k].n > 0 && ra[r.k].avg < 60) {
        acts.push(`Renforcer « ${r.short} » (${ra[r.k].avg} %) par des exercices guidés et une évaluation formatrice courte.`)
      }
    })
    SUBJECTS.forEach((s) => {
      const r = ra[s.r].avg
      const c = ra[s.c].avg
      if (r > 0 && c > 0 && r - c >= 12) {
        acts.push(`${s.name} : écart ressources/compétences de ${r - c} pts — travailler le transfert et la mise en situation.`)
      }
    })
    const hebdoAverages = hebdo.filter((c) => c.scored).map((c) => c.avg)
    if (hebdoAverages.length && gt.avg) {
      const mean = Math.round(hebdoAverages.reduce((a, b) => a + b, 0) / hebdoAverages.length)
      if (mean - gt.avg >= 6) acts.push('Baisse du Grand Test par rapport aux tests hebdomadaires : réviser en spirale avant la prochaine échéance.')
    }
  }
  const need = remediation(db, sid, month)
  if (need.length) acts.push(`${need.length} élève(s) à remédier : former un groupe de besoin et suivre leur progression sur 2 semaines.`)
  if (!acts.length) acts.push('Maintenir le rythme des évaluations hebdomadaires et poursuivre les regroupements par besoin.')
  return { acts, strengths, weakest, ra, need, reference }
}

export function testAverageForSchools(db, schools, month, test) {
  let sum = 0
  let n = 0
  schools.forEach((school) => {
    const c = testStats(db, school.id, month, test)
    if (c.scored) {
      sum += c.scoreSum
      n += c.scored
    }
  })
  return n ? Math.round((sum / n / testMax(test)) * 100) : 0
}

// Agrégat d'un test (semaine / domaine) sur un ensemble d'écoles.
export function testStatsForSchools(db, schools, month, test) {
  const out = { todo: 0, partial: 0, done: 0, absent: 0, total: 0, scoreSum: 0, scored: 0, avg: 0 }
  schools.forEach((school) => {
    const c = testStats(db, school.id, month, test)
    out.todo += c.todo
    out.partial += c.partial
    out.done += c.done
    out.absent += c.absent
    out.total += c.total
    out.scoreSum += c.scoreSum
    out.scored += c.scored
  })
  out.avg = out.scored ? Math.round((out.scoreSum / out.scored / testMax(test)) * 100) : 0
  return out
}
