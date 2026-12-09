import { uid } from './utils'

// Nombre maximal d'entrées conservées dans la base (les plus récentes).
export const JOURNAL_LIMIT = 1000

export const JOURNAL_KINDS = {
  auth: 'Connexion',
  account: 'Comptes',
  school: 'Écoles',
  student: 'Candidats',
  grades: 'Notes',
  cap: 'Cellules CAP',
  settings: 'Paramètres',
  data: 'Données',
  sync: 'Synchronisation',
  journal: 'Journal',
  other: 'Autre',
}

export const JOURNAL_ACTIONS = {
  'auth.login': { kind: 'auth', label: 'Connexion', tone: 'ok', icon: 'bx-log-in' },
  'auth.logout': { kind: 'auth', label: 'Déconnexion', tone: '', icon: 'bx-log-out' },
  'auth.password': { kind: 'auth', label: 'Mot de passe modifié', tone: 'warn', icon: 'bx-lock-alt' },

  'account.create': { kind: 'account', label: 'Compte créé', tone: 'ok', icon: 'bx-user-plus' },
  'account.update': { kind: 'account', label: 'Compte modifié', tone: 'info', icon: 'bx-user' },
  'account.delete': { kind: 'account', label: 'Compte supprimé', tone: 'danger', icon: 'bx-user-x' },
  'account.import': { kind: 'account', label: 'Import de comptes', tone: 'info', icon: 'bx-import' },
  'account.cleanup': { kind: 'account', label: 'Doublon candidat retiré', tone: 'warn', icon: 'bx-shield-quarter' },

  'school.create': { kind: 'school', label: 'École ajoutée', tone: 'ok', icon: 'bx-building-house' },
  'school.update': { kind: 'school', label: 'École modifiée', tone: 'info', icon: 'bx-buildings' },
  'school.delete': { kind: 'school', label: 'École supprimée', tone: 'danger', icon: 'bx-trash' },
  'school.import': { kind: 'school', label: 'Import d’écoles', tone: 'info', icon: 'bx-import' },
  'school.init': { kind: 'school', label: 'Écoles réelles ajoutées', tone: 'info', icon: 'bx-buildings' },
  'school.move': { kind: 'school', label: 'École déplacée', tone: 'warn', icon: 'bx-move' },

  'student.create': { kind: 'student', label: 'Candidat ajouté', tone: 'ok', icon: 'bx-user-plus' },
  'student.import': { kind: 'student', label: 'Import de candidats', tone: 'info', icon: 'bx-import' },
  'student.delete': { kind: 'student', label: 'Candidat retiré', tone: 'warn', icon: 'bx-user-x' },

  'grades.validate': { kind: 'grades', label: 'Saisie validée', tone: 'ok', icon: 'bx-check-shield' },
  'grades.validate_all': { kind: 'grades', label: 'Saisies validées en masse', tone: 'ok', icon: 'bx-check-double' },
  'grades.validate_week': { kind: 'grades', label: 'Saisie de la semaine validée', tone: 'ok', icon: 'bx-check-double' },
  'grades.lock': { kind: 'grades', label: 'Verrouillage des notes', tone: 'warn', icon: 'bx-lock-alt' },
  'grades.unlock': { kind: 'grades', label: 'Déverrouillage des notes', tone: 'warn', icon: 'bx-lock-open-alt' },
  'grades.clear': { kind: 'grades', label: 'Saisies réinitialisées', tone: 'danger', icon: 'bx-trash' },

  'cap.pv.save': { kind: 'cap', label: 'PV CAP enregistré', tone: 'info', icon: 'bx-file-blank' },
  'cap.pv.submit': { kind: 'cap', label: 'PV CAP soumis', tone: 'ok', icon: 'bx-send' },
  'cap.pv.validate': { kind: 'cap', label: 'PV CAP validé', tone: 'ok', icon: 'bx-check-double' },
  'cap.pv.reopen': { kind: 'cap', label: 'PV CAP réouvert', tone: 'warn', icon: 'bx-lock-open-alt' },
  'cap.create': { kind: 'cap', label: 'Cellule créée', tone: 'ok', icon: 'bx-chalkboard' },
  'cap.update': { kind: 'cap', label: 'Cellule modifiée', tone: 'info', icon: 'bx-chalkboard' },
  'cap.delete': { kind: 'cap', label: 'Cellule supprimée', tone: 'danger', icon: 'bx-trash' },
  'cap.init': { kind: 'cap', label: 'Cellules initialisées', tone: 'info', icon: 'bx-list-check' },
  'cap.assign': { kind: 'cap', label: 'École affectée à une cellule', tone: 'info', icon: 'bx-move' },

  'settings.update': { kind: 'settings', label: 'Seuils modifiés', tone: 'info', icon: 'bx-slider-alt' },
  'data.import': { kind: 'data', label: 'Données importées', tone: 'warn', icon: 'bx-import' },
  'data.export': { kind: 'data', label: 'Données exportées', tone: '', icon: 'bx-export' },
  'data.migrate': { kind: 'data', label: 'Notes transférées vers décembre', tone: 'warn', icon: 'bx-calendar-check' },
  'data.reset': { kind: 'data', label: 'Base réinitialisée', tone: 'danger', icon: 'bx-revision' },
  'sync.manual': { kind: 'sync', label: 'Synchronisation manuelle', tone: '', icon: 'bx-refresh' },

  'journal.purge': { kind: 'journal', label: 'Journal purgé', tone: 'warn', icon: 'bx-broom' },
  'journal.clear': { kind: 'journal', label: 'Journal vidé', tone: 'danger', icon: 'bx-trash' },
}

export function journalAction(action) {
  return JOURNAL_ACTIONS[action] || {
    kind: 'other', label: action || 'Action', tone: '', icon: 'bx-info-circle',
  }
}

// Construit une entrée immutable : l'auteur est figé au moment de l'action.
export function makeJournalEntry(who, action, detail = '', extra = {}) {
  const meta = journalAction(action)
  const clean = { ...extra }
  delete clean.who
  delete clean.action
  delete clean.detail
  return {
    id: uid(),
    at: new Date().toISOString(),
    action,
    kind: meta.kind,
    label: meta.label,
    detail: String(detail || '').slice(0, 500),
    role: who?.role || '',
    userId: who?.userId || (who?.role === 'super' ? 'super' : ''),
    name: who?.name || who?.email || who?.username || 'Compte',
    email: who?.email || who?.username || '',
    ...clean,
  }
}

export function sortJournal(entries = []) {
  return [...entries].sort((a, b) => {
    const ta = new Date(a?.at || 0).getTime() || 0
    const tb = new Date(b?.at || 0).getTime() || 0
    return tb - ta
  })
}
