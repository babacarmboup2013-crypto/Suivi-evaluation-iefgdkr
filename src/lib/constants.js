export const DB_KEY = 'cm2_apc_db_v2'
export const SESSION_KEY = 'cm2_apc_session_v2'

export const MONTHS = [
  'Octobre', 'Novembre', 'Décembre', 'Janvier',
  'Février', 'Mars', 'Avril', 'Mai', 'Juin',
]

export const DISTRICTS = [
  'Biscuiterie / Grand Dakar',
  'Dieuppeul Derklé / Sicap Liberté',
  'HANN BEL AIR',
  'HLM',
]

// Bureaux des administrateurs principaux. Le bureau BEXCO est limité aux
// rubriques de pilotage (voir NAV.adminRestricted).
export const BUREAUX = ['ief', 'sg', 'inspecteurs', 'bexco', 'suivi-évaluation']
export const BUREAU_RESTRICTED = 'bexco'
export const BUREAU_LABEL = {
  ief: 'IEF',
  sg: 'SG',
  inspecteurs: 'Inspecteurs',
  bexco: 'BEXCO',
  'suivi-évaluation': 'Suivi-évaluation',
}

// Les 40 écoles réelles du dispositif (id stable pour la fusion entre postes)
export const SCHOOLS_40 = [
  ['EE AMADOU DIAGNE WORE', 'Biscuiterie / Grand Dakar'],
  ['EE BISCUITERIE / A', 'Biscuiterie / Grand Dakar'],
  ['EE BISCUITERIE / B', 'Biscuiterie / Grand Dakar'],
  ['EE CHEIKH MOUHAMADOU SAKHO A', 'Biscuiterie / Grand Dakar'],
  ['EE CHEIKH MOUHAMADOU SAKHO B', 'Biscuiterie / Grand Dakar'],
  ['EE MASSIGA SENE', 'Biscuiterie / Grand Dakar'],
  ['EE AMADOU IBRAHIMA SECK A', 'Biscuiterie / Grand Dakar'],
  ['EE AMADOU IBRAHIMA SECK B', 'Biscuiterie / Grand Dakar'],
  ['EE DERKLE 2A', 'Dieuppeul Derklé / Sicap Liberté'],
  ['EE DERKLE 2B', 'Dieuppeul Derklé / Sicap Liberté'],
  ['EE DERKLE 3', 'Dieuppeul Derklé / Sicap Liberté'],
  ['EE NDARY NIANG A', 'Biscuiterie / Grand Dakar'],
  ['EE IMAM ABDOU NDIAYE 2', 'Biscuiterie / Grand Dakar'],
  ['EE IMAM ABDOU NDIAYE 3', 'Biscuiterie / Grand Dakar'],
  ['EE MAGATTE CODOU SARR NDIAYE A', 'Biscuiterie / Grand Dakar'],
  ['EE MAGATTE CODOU SARR NDIAYE B', 'Biscuiterie / Grand Dakar'],
  ['EE ROUTE DES PUITS', 'HANN BEL AIR'],
  ['EE IBRAHIMA KOITE', 'HLM'],
  ['EE CAMP ABDOU DIASSE', 'HLM'],
  ['EE CASA ESPAGNA', 'HLM'],
  ['EE ELH BARA GUEYE A', 'HLM'],
  ['EE ELH BARA GUEYE B', 'HLM'],
  ['EE EL HADJ DOUDOU MBATHIE', 'HLM'],
  ['EE HANN-MONTAGNE /A', 'HANN BEL AIR'],
  ['EE HANN-MONTAGNE /B', 'HANN BEL AIR'],
  ['EE KAWABATAYASUNARI', 'HANN BEL AIR'],
  ['EE OUAGOU NIAYES 3 A', 'HANN BEL AIR'],
  ['EE HLM 4A', 'HLM'],
  ['EE HLM 4B', 'HLM'],
  ['EE HLM 4D', 'HLM'],
  ['EE HLM 4E', 'HLM'],
  ['EE OUAGOU NIAYES HLM', 'HLM'],
  ['EE OUAGOU NIAYES LIONS', 'HANN BEL AIR'],
  ['EE LIBERTE 1', 'Dieuppeul Derklé / Sicap Liberté'],
  ['EE LIBERTE 6A', 'Dieuppeul Derklé / Sicap Liberté'],
  ['EE LIBERTE 6B', 'Dieuppeul Derklé / Sicap Liberté'],
  ['EE LIBERTE 6 BARAKA', 'Dieuppeul Derklé / Sicap Liberté'],
  ['EE ISSA KANE', 'HLM'],
  ['EE NDARY NIANG B', 'Biscuiterie / Grand Dakar'],
  ['EE OUAGOU NIAYES 3 B', 'HANN BEL AIR'],
]

export const schoolSeedId = (index) => `sch${String(index + 1).padStart(2, '0')}`

export const CELLS_22 = Array.from({ length: 22 }, (_, i) => {
  const district = DISTRICTS[i % DISTRICTS.length]
  return [`Cellule d'animation pédagogique ${String(i + 1).padStart(2, '0')}`, district]
})
export const cellSeedId = (index) => `cell${String(index + 1).padStart(2, '0')}`

export const TESTS = [
  { k: 'S1', label: 'S1', desc: 'LC — Langue & Communication' },
  { k: 'S2', label: 'S2', desc: 'Maths — Mathématiques' },
  { k: 'S3', label: 'S3', desc: 'ESVS — Éducation à la Science et à la Vie Sociale' },
  { k: 'S4', label: 'Grand Test', desc: 'Grand Test — Toutes les rubriques' },
]

export const RUBRICS = [
  { k: 'lcR', label: 'Langue & Communication — Ressources', short: 'LC · Ressources', max: 40, subject: 'Langue & Communication' },
  { k: 'lcC', label: 'Langue & Communication — Compétences', short: 'LC · Compétences', max: 60, subject: 'Langue & Communication' },
  { k: 'maR', label: 'Mathématiques — Ressources', short: 'Maths · Ressources', max: 40, subject: 'Mathématiques' },
  { k: 'maC', label: 'Mathématiques — Compétences', short: 'Maths · Compétences', max: 60, subject: 'Mathématiques' },
  { k: 'dmR', label: 'Découverte du Monde — Ressources', short: 'DM · Ressources', max: 24, subject: 'Découverte du Monde' },
  { k: 'dmC', label: 'Découverte du Monde — Compétences', short: 'DM · Compétences', max: 16, subject: 'Découverte du Monde' },
  { k: 'ddR', label: 'Éducation au Développement Durable — Ressources', short: 'EDD · Ressources', max: 24, subject: 'Éducation au Développement Durable' },
  { k: 'ddC', label: 'Éducation au Développement Durable — Compétences', short: 'EDD · Compétences', max: 16, subject: 'Éducation au Développement Durable' },
]

export const TOTAL = 280

// Rubriques évaluées selon le test de la semaine
export const TEST_RUBRICS = {
  S1: ['lcR', 'lcC'],
  S2: ['maR', 'maC'],
  S3: ['dmR', 'dmC', 'ddR', 'ddC'],
  // Le Grand Test (semaine 4) regroupe toutes les rubriques
  S4: ['lcR', 'lcC', 'maR', 'maC', 'dmR', 'dmC', 'ddR', 'ddC'],
}

export const rubricKeysForTest = (test) => TEST_RUBRICS[test] || TEST_RUBRICS.S4
export const rubricsForTest = (test) => rubricKeysForTest(test)
  .map((k) => RUBRICS.find((r) => r.k === k))
  .filter(Boolean)
export const testMax = (test) => rubricsForTest(test).reduce((sum, r) => sum + r.max, 0)

export const SUBJECTS = [
  { name: 'Langue & Communication', r: 'lcR', c: 'lcC', max: 100 },
  { name: 'Mathématiques', r: 'maR', c: 'maC', max: 100 },
  { name: 'Découverte du Monde', r: 'dmR', c: 'dmC', max: 40 },
  { name: 'Éducation au Développement Durable', r: 'ddR', c: 'ddC', max: 40 },
]

export const STATUS_LABEL = {
  done: 'Noté',
  partial: 'Partiel',
  todo: 'À noter',
  absent: 'Absent',
}

export const PV_STATUS = {
  draft: { label: 'Brouillon', cls: 'warn' },
  submitted: { label: 'Soumis', cls: 'info' },
  validated: { label: 'Validé', cls: 'ok' },
}

const ADMIN_NAV = [
  ['dashboard', '🧭', 'Tableau de bord'],
  ['global', '📊', 'Synthèse globale'],
  ['schools', '🏫', 'Écoles'],
  ['supervision', '✅', 'Supervision des saisies'],
  ['synthesis', '🏫', 'Synthèse par école'],
  ['cells', '📋', 'Cellules CAP'],
  ['exports', '⇄', 'Exports'],
  ['factures', '📄', 'Fiches PDF'],
]

// Les cinq rubriques autorisées pour un administrateur principal du BEXCO.
const ADMIN_RESTRICTED_NAV = ADMIN_NAV.slice(0, 5)

export const NAV = {
  adminRestricted: ADMIN_RESTRICTED_NAV,
  super: [
    ['dashboard', '🧭', 'Tableau de bord'],
    ['global', '📊', 'Synthèse globale'],
    ['schools', '🏫', 'Écoles'],
    ['students', '🧾', 'Élèves'],
    ['supervision', '✅', 'Supervision des saisies'],
    ['synthesis', '🏫', 'Synthèse par école'],
    ['cells', '📋', 'Cellules CAP'],
    ['users', '👥', 'Utilisateurs'],
    ['journal', '📜', 'Journal d’activité'],
    ['exports', '⇄', 'Exports'],
    ['factures', '📄', 'Fiches PDF'],
    ['settings', '⚙️', 'Paramètres'],
  ],
  principal: [
    ['dashboard', '🧭', 'Tableau de bord'],
    ['global', '📊', 'Synthèse globale'],
    ['schools', '🏫', 'Écoles'],
    ['supervision', '✅', 'Supervision des saisies'],
    ['synthesis', '🏫', 'Synthèse par école'],
    ['cells', '📋', 'Cellules CAP'],
    ['users', '👥', 'Utilisateurs'],
    ['exports', '⇄', 'Exports'],
    ['factures', '📄', 'Fiches PDF'],
  ],
  admin: ADMIN_NAV,
  director: [
    ['dashboard', '🧭', 'Tableau de bord'],
    ['students', '🧾', 'Mes élèves'],
    ['grades', '✍️', 'Saisie des notes'],
    ['mysynthesis', '📈', 'Ma synthèse'],
    ['supervision', '✅', 'Suivi de mon école'],
    ['factures', '📄', 'Fiche de résultats'],
  ],
  operator: [
    ['students', '🧾', 'Mes élèves'],
    ['grades', '✍️', 'Saisie des notes'],
    ['mysynthesis', '📈', 'Ma synthèse'],
    ['factures', '📄', 'Fiche de résultats'],
  ],
  cell: [
    ['mypv', '📋', 'Mes PV de séance'],
  ],
}

export const ROLE_LABEL = {
  super: 'Super Administrateur',
  principal: 'Administrateur principal',
  admin: 'Administrateur',
  director: 'Directeur d’école',
  operator: 'Opérateur de saisie',
  cell: 'Responsable de cellule CAP',
}
