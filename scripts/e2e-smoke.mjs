// End-to-end smoke test: launches the built app with a throw-away data
// folder and walks through the Phase 1 flows like a real user.
//
//   npm run build && npm run e2e            (screenshots in ./e2e-screens)
//
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright-core'

const root = resolve(import.meta.dirname, '..')
const screens = process.env.E2E_SCREENS ?? join(root, 'e2e-screens')
const dataDir = mkdtempSync(join(tmpdir(), 'optics-e2e-'))
mkdirSync(screens, { recursive: true })

const OWNER = { name: 'Amina Benali', username: 'amina', password: 'amina-2026' }
const SELLER = { name: 'Yacine Haddad', username: 'yacine', temp: 'temp-123', password: 'yacine-2026' }

let step = 0
async function shot(page, name) {
  step++
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(screens, `${String(step).padStart(2, '0')}-${name}.png`) })
}

function check(condition, message) {
  if (!condition) throw new Error(`Check failed: ${message}`)
  console.log(`  ✓ ${message}`)
}

async function launch() {
  const app = await electron.launch({
    args: [root],
    cwd: root,
    env: { ...process.env, OPTICS_DATA_DIR: dataDir },
  })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1280, height: 820 })
  return { app, page }
}

let app
try {
  console.log(`Data folder: ${dataDir}`)
  let page
  ;({ app, page } = await launch())

  console.log('First run setup')
  await page.getByText('Bienvenue dans Optics').waitFor()
  await shot(page, 'setup-fr')
  await page.getByLabel('Nom de la boutique').fill('Optique El Nour')
  await page.getByLabel('Nom complet').fill(OWNER.name)
  await page.getByLabel('Nom d’utilisateur').fill(OWNER.username)
  await page.getByLabel('Mot de passe', { exact: false }).first().fill(OWNER.password)
  await page.getByLabel('Confirmer le mot de passe').fill('different')
  await page.getByRole('button', { name: 'Créer la boutique' }).click()
  await page.getByText('Ne correspond pas').waitFor()
  check(true, 'password confirmation mismatch is caught')
  await page.getByLabel('Confirmer le mot de passe').fill(OWNER.password)
  await page.getByRole('button', { name: 'Créer la boutique' }).click()
  await page.getByRole('heading', { name: `Bonjour, ${OWNER.name}` }).waitFor()
  check(await page.getByText('Valeurs légales à vérifier').isVisible(), 'home warns about unverified legal values')
  await shot(page, 'home-owner')

  console.log('Shop settings')
  await page.getByRole('link', { name: 'Boutique' }).click()
  await page.getByLabel('NIF').fill('12AB')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await page.getByText('Valeur non valide').waitFor()
  check(true, 'invalid NIF is rejected next to the field')
  await page.getByLabel('NIF').fill('000016001234567')
  await page.getByLabel('Ville / wilaya').fill('Blida')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await page.getByText('Modifications enregistrées').waitFor()
  await shot(page, 'shop')

  console.log('Legal values')
  await page.getByRole('link', { name: 'Valeurs légales' }).click()
  await page.getByText('Non renseignée').first().waitFor()
  check((await page.getByText('Non renseignée').count()) === 2, 'no legal value is pre-filled')
  await shot(page, 'legal')

  console.log('Users')
  await page.getByRole('link', { name: 'Utilisateurs' }).click()
  await page.getByRole('button', { name: 'Ajouter un utilisateur' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nom complet').fill(SELLER.name)
  await dialog.getByLabel('Nom d’utilisateur').fill(SELLER.username)
  await dialog.getByLabel('Mot de passe provisoire').fill(SELLER.temp)
  await dialog.getByRole('button', { name: 'Enregistrer' }).click()
  await page.getByText('Utilisateur créé').waitFor()
  check(await page.getByText('Doit changer son mot de passe').isVisible(), 'new user must change password')
  await shot(page, 'users')

  console.log('Backups')
  await page.getByRole('link', { name: 'Sauvegardes' }).click()
  await page.getByRole('button', { name: 'Sauvegarder maintenant' }).click()
  await page.getByText('Sauvegarde terminée').waitFor()
  // One automatic backup right after setup + the manual one.
  await page.getByRole('button', { name: 'Restaurer', exact: true }).nth(1).waitFor()
  check(true, 'automatic and manual backups are listed')
  await shot(page, 'backups')

  console.log('Arabic, right-to-left')
  await page.getByText('ع', { exact: true }).click()
  await page.getByRole('link', { name: 'الرئيسية' }).click()
  await page.getByRole('heading', { name: `مرحبًا، ${OWNER.name}` }).waitFor()
  check((await page.evaluate(() => document.documentElement.dir)) === 'rtl', 'layout switches to right-to-left')
  await shot(page, 'home-ar')
  await page.getByRole('link', { name: 'المستخدمون' }).click()
  await page.getByRole('table').waitFor()
  await shot(page, 'users-ar')
  await page.getByRole('link', { name: 'سجل النشاط' }).click()
  await page.getByText('إنشاء المحل').waitFor()
  await shot(page, 'audit-ar')
  await page.getByText('FR', { exact: true }).click()

  console.log('Seller: forced password change, limited menu')
  await page.getByText(OWNER.name).first().click()
  await page.getByRole('menuitem', { name: 'Se déconnecter' }).click()
  await page.getByRole('button', { name: 'Se connecter' }).waitFor()
  await page.getByLabel('Nom d’utilisateur').fill(SELLER.username)
  await page.getByLabel('Mot de passe').fill('wrong-password')
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await page.getByText('Nom d’utilisateur ou mot de passe incorrect.').waitFor()
  check(true, 'wrong password is refused')
  await shot(page, 'login-error')
  await page.getByLabel('Mot de passe').fill(SELLER.temp)
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await page.getByText('Pour votre sécurité').waitFor()
  await shot(page, 'forced-password')
  await page.getByLabel('Mot de passe actuel').fill(SELLER.temp)
  await page.getByLabel(/^Nouveau mot de passe/).fill(SELLER.password)
  await page.getByLabel('Confirmer le nouveau mot de passe').fill(SELLER.password)
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click()
  await page.getByRole('heading', { name: `Bonjour, ${SELLER.name}` }).waitFor()
  check((await page.getByRole('link', { name: 'Utilisateurs' }).count()) === 0, 'seller does not see settings')
  await shot(page, 'home-seller')

  console.log('Quit backup')
  await app.close()
  app = null
  const backups = readdirSync(join(dataDir, 'backups'))
  check(backups.some((name) => name.endsWith('_quit.sqlite')), 'a backup is written when the app closes')

  console.log('Restart keeps data')
  ;({ app, page } = await launch())
  await page.getByRole('heading', { name: 'Optique El Nour' }).waitFor()
  check(true, 'shop name shown on the login screen after restart')
  await app.close()
  app = null

  console.log(`\nAll checks passed. Screenshots: ${screens}`)
} catch (error) {
  console.error('\nE2E FAILED:', error)
  process.exitCode = 1
} finally {
  if (app) await app.close().catch(() => {})
  if (existsSync(dataDir) && !process.env.E2E_KEEP_DATA) rmSync(dataDir, { recursive: true, force: true })
}
