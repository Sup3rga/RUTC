import { useState } from 'react'
import { Button, Card, CardBody, Input } from '@heroui/react'
import { setAuth } from '@/lib/database'
import { getCredentials } from '@/lib/auth'

/** Connexion administrateur (identifiants par défaut : admin / admin, modifiable via « Mot de passe »). */
export default function LoginPage({ onOk }: { onOk: () => void }) {
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const [error, setError] = useState(false)
  const credentials = getCredentials()

  const go = () => {
    if (user === credentials.username && pass === credentials.password) {
      setAuth(true)
      onOk()
    } else {
      setError(true)
    }
  }

  return (
    <div className="grid min-h-screen place-items-center">
      <Card className="w-[360px]" shadow="sm">
        <CardBody className="gap-3 p-8">
          <div className="flex items-center gap-3">
            <span className="size-[22px] rounded-full border-4 border-sand shadow-[inset_0_0_0_3px_#c8981a]" />
            <b className="text-lg">RUTC Manager</b>
          </div>
          <h2 className="mt-2 text-xl font-semibold">Connexion administrateur</h2>
          <Input label="Identifiant" variant="bordered" value={user} onValueChange={setUser} />
          <Input label="Mot de passe" type="password" variant="bordered" value={pass} onValueChange={setPass} onKeyDown={(e) => e.key === 'Enter' && go()} />
          <Button color="primary" onPress={go}>Se connecter</Button>
          {error && <p className="text-sm text-danger">Identifiant ou mot de passe incorrect.</p>}
          <small className="text-default-500">Par défaut : admin / admin</small>
        </CardBody>
      </Card>
    </div>
  )
}
