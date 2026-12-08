// Lancé par `npm run tauri dev` : serveur de développement (fenêtre de l'application)
// + reconstruction continue de dist/ (la page de saisie mobile y est lue par le serveur de saisie à distance).
import { spawn } from 'node:child_process'

const start = (args) => spawn('npx', ['vite', ...args], { stdio: 'inherit', shell: true })
const children = [start(['build', '--watch']), start([])]

const stop = () => children.forEach((child) => { try { child.kill() } catch { /* déjà arrêté */ } })
process.on('SIGINT', () => { stop(); process.exit(0) })
process.on('SIGTERM', () => { stop(); process.exit(0) })
process.on('exit', stop)
children.forEach((child) => child.on('exit', (code) => { if (code) { stop(); process.exit(code) } }))
