import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import './App.css'

type Hayon = {
  reference: string
  serie: string
  statut: 'En stock' | 'Sorti'
}

type Profil = {
  role: 'admin' | 'entree' | 'sortie'
  full_name: string
}


type Mouvement = {
  id: number
  reference: string
  serie: string
  type: string
  numero_facture: string | null
  created_at: string
  annule_le: string | null
  annule_par: string | null
  motif_annulation: string | null
}


// Lecture de la photo via Google Vision et Supabase, sans code-barres.
function ScannerCamera({ onScan, onFermer }: {
  onScan: (serie: string, reference: string) => void
  onFermer: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('Photographie toute l’étiquette, à l’endroit et bien nette.')
  const [candidats, setCandidats] = useState<string[]>([])
  const [numero, setNumero] = useState('')
  const [modele, setModele] = useState('')
  const lire = async (file: File) => {
    setBusy(true)
    setCandidats([])
    setNumero('')
    setModele('')
    const url = URL.createObjectURL(file)
    try {
      setMessage('Préparation de la photo…')
      const img = new Image()
      img.src = url
      await img.decode()
      const scale = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas indisponible')
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      const image = canvas.toDataURL('image/jpeg', 0.92).split(',')[1]
      setMessage('Analyse de l’étiquette avec Google Vision…')
      const { data, error } = await supabase.functions.invoke('scan-etiquette', {
        body: { image },
      })
      if (error) {
        let detail = error.message
        try {
          const response = await error.context?.json()
          if (response?.error) detail = String(response.error)
        } catch { /* conserver le message initial */ }
        throw new Error(detail)
      }
      if (!data || data.error) throw new Error(data?.error || 'Réponse OCR vide')
      const nums: string[] = Array.isArray(data.numeros)
        ? data.numeros.map(String).filter((n: string) => /^\d{8}$/.test(n)) : []
      const suggestion = String(data.serie || '')
      if (/^\d{8}$/.test(suggestion) && !nums.includes(suggestion)) nums.unshift(suggestion)
      const ref = typeof data.reference === 'string' ? data.reference.toUpperCase() : ''
      setCandidats([...new Set(nums)])
      setNumero(/^\d{8}$/.test(suggestion) ? suggestion : nums[0] || '')
      setModele(ref)
      setMessage(!nums.length ? 'Aucun numéro de 8 chiffres détecté. Reprends une photo ou saisis le numéro manuellement.' : !ref ? 'Numéro détecté, mais référence introuvable. Vérifie et complète les champs.' : 'Vérifie le numéro EN GRAS et la référence avant de confirmer.')
    } catch (e) {
      console.error('Google Vision', e)
      setMessage('Erreur de lecture : ' + (e instanceof Error ? e.message : String(e)) + '. Réessaie ou saisis manuellement.')
    } finally {
      URL.revokeObjectURL(url)
      setBusy(false)
    }
  }
  return <div className="scanner">
    <p role="status">{message}</p>
    <input aria-label="Photographier une étiquette" type="file" onClick={e => { e.currentTarget.value = '' }} accept="image/*" capture="environment" disabled={busy} onChange={e => { const f=e.target.files?.[0]; if(f) void lire(f) }} />
    <label>Numéros détectés (choisir celui en gras)</label>
    <div className="actions">{candidats.map(n => <button type="button" key={n} onClick={() => setNumero(n)} disabled={busy}>{n}</button>)}</div>
    <label>Numéro de série en gras</label><input value={numero} onChange={e=>setNumero(e.target.value)} inputMode="numeric" />
    <label>Référence détectée</label><input value={modele} onChange={e=>setModele(e.target.value.toUpperCase())} />
    <div className="actions"><button className="bouton-principal" disabled={busy || !/^\d{8}$/.test(numero)} onClick={()=>onScan(numero,modele)}>Confirmer la lecture</button><button disabled={busy} onClick={onFermer}>Fermer</button></div>
  </div>
}

function Logo() {
  return <div className="logo"><img src="/dhollandia-logo.png" alt="DHOLLANDIA" onError={e=>{e.currentTarget.style.display='none'}}/><h2>DHOLLANDIA</h2><span>MAROC · GESTION DE STOCK</span></div>
}

function App() {
  const [session, setSession] = useState<any>(null)
  const [profil, setProfil] = useState<Profil | null>(null)
  const [hayons, setHayons] = useState<Hayon[]>([])
  const [mouvements, setMouvements] = useState<Mouvement[]>([])
  const [pageHistorique, setPageHistorique] = useState(1)
const [totalMouvements, setTotalMouvements] = useState(0)
const [rechercheHistorique, setRechercheHistorique] = useState('')
const [filtreType, setFiltreType] = useState('')
const [dateDebut, setDateDebut] = useState('')
const [dateFin, setDateFin] = useState('')
const mouvementsParPage = 50
  const [modificationsFactures, setModificationsFactures] = useState<{
    id: number
    mouvement_id: number
    serie: string
    reference: string
    ancienne_facture: string | null
    nouvelle_facture: string | null
    modifie_par: string
    nom_utilisateur: string
    date_modification: string
  }[]>([])
  const [chargement, setChargement] = useState(true)
  const [operation, setOperation] = useState(false)
  const [erreur, setErreur] = useState('')

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  const [page, setPage] = useState('dashboard')
  const [recherche, setRecherche] = useState('')
  const [reference, setReference] = useState('')
  const [serie, setSerie] = useState('')
  const [lot, setLot] = useState<{serie:string; reference:string}[]>([])
  const [bilanLot, setBilanLot] = useState('')
  const [seriesSupplementaires, setSeriesSupplementaires] = useState<string[]>([])
  const [numeroFacture, setNumeroFacture] = useState('')
  const [cameraOuverte, setCameraOuverte] = useState(false)
  
  const [utilisateurMotDePasse, setUtilisateurMotDePasse] = useState(
    'facturation@dhollandia.ma'
  )
  const [nouveauMotDePasse, setNouveauMotDePasse] = useState('')

  useEffect(() => {
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) setErreur(error.message)
      setSession(data.session)
      if (!data.session) setChargement(false)
    }).catch(e => {
      setErreur('Session inaccessible : ' + String(e))
      setChargement(false)
    })

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nouvelleSession) => {
        setSession(nouvelleSession)

        if (!nouvelleSession) {
          setProfil(null)
          setLot([])
          setHayons([])
          setMouvements([])
          setChargement(false)
        }
      }
    )

    return () => listener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session?.user?.id) return

    let actif = true

    const initialiser = async () => {
      setChargement(true)
      setErreur('')

      const { data, error } = await supabase
        .from('profiles')
        .select('role, full_name')
        .eq('user_id', session.user.id)
        .single()

      if (!actif) return

      if (error || !data) {
        setErreur('Profil utilisateur introuvable.')
        setProfil(null)
        setChargement(false)
        return
      }

      setProfil(data as Profil)
      setPage(
        data.role === 'entree'
          ? 'ajouter'
          : data.role === 'sortie'
            ? 'sortie'
            : 'dashboard'
            )
      
            await chargerDonnees()
            if (actif) setChargement(false)
          }
      
          void initialiser().catch(e => {
            if (actif) { setErreur(String(e)); setChargement(false) }
          })
      
          return () => { actif = false }
        }, [session?.user?.id])
      
        const chargerDonnees = async () => {
          const stock = await supabase
            .from('hayons')
            .select('reference, serie, statut')
            .order('serie')
      
          if (stock.error) {
            setErreur(stock.error.message)
          } else {
            setHayons((stock.data ?? []) as Hayon[])
            setErreur('')
          }
      
          let requete = supabase
  .from('mouvements')
  .select(
    'id, reference, serie, type, numero_facture, created_at, annule_le, annule_par, motif_annulation',
    { count: 'exact' }
  )

const recherche = rechercheHistorique.trim()

if (recherche) {
  const terme = recherche.replace(/[(),%_*"\\]/g, '')
  if (terme) {
    requete = requete.or(
      `serie.ilike.%${terme}%,reference.ilike.%${terme}%,numero_facture.ilike.%${terme}%`
    )
  }
}

if (filtreType) {
  requete = requete.eq('type', filtreType)
}

if (dateDebut) {
  requete = requete.gte(
    'created_at',
    new Date(dateDebut + 'T00:00:00').toISOString()
  )
}

if (dateFin) {
  const fin = new Date(dateFin + 'T00:00:00')
  fin.setDate(fin.getDate() + 1)
  requete = requete.lt('created_at', fin.toISOString())
}

const historique = await requete
  .order('created_at', { ascending: false })
  .order('id', { ascending: false })
  .range(
    (pageHistorique - 1) * mouvementsParPage,
    pageHistorique * mouvementsParPage - 1
  )

if (historique.error) {
  console.error('Historique :', historique.error.message)
} else {
  setMouvements(historique.data ?? [])
  setTotalMouvements(historique.count ?? 0)
}
          const modifications = await supabase
          .from('historique_modifications_factures')
          .select('*')
          .order('date_modification', { ascending: false })
          .limit(100)
    
        if (modifications.error) {
          setModificationsFactures([])
          setErreur('Traçabilité : ' + modifications.error.message)
        } else {
          setModificationsFactures(modifications.data ?? [])
        }
      }
      useEffect(() => {
        if (!session || !profil) return
        if (profil.role !== 'admin' && profil.role !== 'sortie') return
        if (page !== 'historique') return
      
        const timer = setTimeout(() => {
          void chargerDonnees()
        }, 300)
      
        return () => clearTimeout(timer)
      }, [
        session?.user?.id,
        profil?.role,
        page,
        pageHistorique,
        rechercheHistorique,
        filtreType,
        dateDebut,
        dateFin
      ])
        const connexion = async () => {
          if (operation) return
          setOperation(true)
          setErreur('')
          try {
            const { error } = await supabase.auth.signInWithPassword({
              email: email.trim(),
              password
            })
            if (error) setErreur(error.message)
          } catch (e) {
            setErreur('Connexion impossible : ' + String(e))
          } finally {
            setOperation(false)
          }
        }
      
        const modifierMotDePasse = async () => {
          if (nouveauMotDePasse.length < 12) {
            alert('Le mot de passe doit contenir au moins 12 caractères.')
            return
          }
        
          if (!window.confirm(
            `Modifier le mot de passe de ${utilisateurMotDePasse} ?`
          )) return
        
          setOperation(true)
        
          try {
            const { data, error } = await supabase.functions.invoke(
              'admin-reset-password',
              {
                body: {
                  email: utilisateurMotDePasse,
                  password: nouveauMotDePasse,
                },
              }
            )
        
            if (error) throw error
            if (!data?.success) {
              throw new Error('Modification non confirmée')
            }
        
            setNouveauMotDePasse('')
            alert('Mot de passe modifié avec succès.')
          } catch (e: any) {
            alert('Erreur : ' + (e?.message || String(e)))
          } finally {
            setOperation(false)
          }
          }
          
          const deconnexion = async () => {
            const { error } = await supabase.auth.signOut()
          if (error) setErreur(error.message)
        }
      
        const executerMouvement = async (
          type: 'Entrée' | 'Sortie',
          numero: string,
          ref: string,
          facture: string
        ) => {
          if (operation) return
      
          const num = numero.trim()
          const modele = ref.trim().toUpperCase()
          const facturePropre = facture.trim()
      
          if (!num) {
            alert('Le numéro de série est obligatoire.')
            return
          }
      
          if (type === 'Entrée' && !modele) {
            alert('La référence du hayon est obligatoire.')
            return
          }
      
          if (type === 'Sortie' && !facturePropre && profil?.role !== 'admin') {
            alert('Le numéro de facture est obligatoire.')
            return
          }
      
          setOperation(true)
      
          try {
            const { error } = await supabase.rpc('mouvement', {
              p_type: type,
              p_serie: num,
              p_reference: modele || null,
              p_numero_facture: type === 'Sortie' ? facturePropre : null
            })
            if (error) {
              alert(
                'Erreur Supabase : ' +
                JSON.stringify({
                  message: error.message,
                  details: error.details,
                  hint: error.hint,
                  code: error.code
                }, null, 2)
              )
              throw error
            }
            setSerie('')
            setReference('')
            if (type === 'Entrée') setNumeroFacture('')
            await chargerDonnees()
            alert(type === 'Entrée' ? 'Entrée enregistrée avec succès.' : 'Sortie enregistrée avec succès.')
      
          } catch (e) {
            console.error('Erreur complète :', e)
            console.log('TYPE ERREUR :', typeof e)
            console.log('MESSAGE :', (e as any)?.message)
            console.log('DETAILS :', (e as any)?.details)
            console.log('CODE :', (e as any)?.code)
alert(
  'Erreur inattendue : ' +
  (e instanceof Error
    ? e.message
    : JSON.stringify(e, null, 2))
)
          } finally {
            setOperation(false)
          }
        }
      
        const changerPage = (nouvellePage: string) => {
          setCameraOuverte(false)
          setSerie(''); setReference(''); setSeriesSupplementaires([])
          setPage(nouvellePage)
        }
      
        const receptionScan = (numero: string, modele: string) => {
          const existant = hayons.find(h => h.serie === numero)
          if (page === 'sortie' && serie.trim()) {
            if (![serie, ...seriesSupplementaires].includes(numero)) setSeriesSupplementaires(old => [...old, numero])
          } else setSerie(numero)
          setReference(existant?.reference || modele)
          setCameraOuverte(false)
        }
        const ajouterLot = () => {
          const num = serie.trim(), ref = reference.trim().toUpperCase()
          if (!/^\d{8}$/.test(num) || !ref) { alert('Vérifie la référence et les 8 chiffres du numéro de série.'); return }
          if (lot.some(h=>h.serie===num) || hayons.some(h=>h.serie===num && h.statut==='En stock')) { alert('Ce hayon est déjà dans la liste ou en stock.'); return }
          setLot(old=>[...old,{serie:num,reference:ref}]); setSerie(''); setReference(''); setBilanLot('')
        }
        const enregistrerLot = async () => {
          if (operation || !lot.length) return
          if (serie.trim() || reference.trim()) { alert('Ajoute d’abord le hayon en cours à la liste.'); return }
          setOperation(true); setBilanLot('')
          let ok = 0; const erreurs: string[] = []
          try {
            for (const h of lot) {
              try {
                const {error} = await supabase.rpc('mouvement',{p_type:'Entrée',p_serie:h.serie,p_reference:h.reference,p_numero_facture:null})
                if(error) throw error
                ok++; setLot(old=>old.filter(x=>x.serie!==h.serie))
              } catch(e) { erreurs.push(h.serie + ' : ' + ((e as {message?:string})?.message || String(e))) }
            }
            await chargerDonnees()
          } finally { setOperation(false); setBilanLot(`${ok} entrée(s) enregistrée(s). ` + erreurs.join(' | ')) }
        }

        const exporterCSV = async () => {
          const dernieresSorties = new Map<string, string>()
          const tailleLot = 500
          let debut = 0
        
          while (true) {
            const { data, error } = await supabase
              .from('mouvements')
              .select('serie, numero_facture, created_at, id')
              .eq('type', 'Sortie')
              .is('annule_le', null)
              .order('created_at', { ascending: false })
              .order('id', { ascending: false })
              .range(debut, debut + tailleLot - 1)
        
            if (error) {
              alert('Erreur export : ' + error.message)
              return
            }
        
            for (const m of data ?? []) {
              if (!dernieresSorties.has(m.serie)) {
                dernieresSorties.set(m.serie, m.numero_facture ?? '')
              }
            }
        
            if (!data || data.length < tailleLot) break
            debut += tailleLot
          }
        
          const lignes = [
            ['Référence', 'Numéro de série', 'Statut', 'Traçabilité sortie (BL / FA)'],
            ...hayons.map(h => [
              h.reference,
              h.serie,
              h.statut,
              h.statut === 'Sorti'
                ? dernieresSorties.get(h.serie) ?? ''
                : ''
            ])
          ]
      
          const contenu = lignes
            .map(ligne =>
              ligne.map(v =>
                '"' + String(v).replace(/"/g, '""') + '"'
              ).join(';')
            )
            .join('\r\n')
      
          const blob = new Blob(['\uFEFF' + contenu], {
            type: 'text/csv;charset=utf-8'
          })
      
          const url = URL.createObjectURL(blob)
          const lien = document.createElement('a')
          lien.href = url
          lien.download = 'stock-dhollandia-maroc.csv'
          lien.click()
          URL.revokeObjectURL(url)
        }
      
        const estAdmin = profil?.role === 'admin'
        const peutEntrer = estAdmin || profil?.role === 'entree'
        const peutSortir = estAdmin || profil?.role === 'sortie'
      
        const enStock = hayons.filter(
          h => h.statut === 'En stock'
        ).length
      
        const sortis = hayons.filter(
          h => h.statut === 'Sorti'
        ).length
      
        const references = new Set(
          hayons.map(h => h.reference)
        ).size
      
        const resultats = hayons.filter(h =>
          h.reference.toLowerCase().includes(
            recherche.toLowerCase()
          ) || h.serie.includes(recherche)
        )
      
        if (!session) {
          return (
            <div className="application">
              <main className="contenu">
                <section className="panneau formulaire">
                  <Logo />
                  <h2>Connexion à la gestion de stock</h2>
      
                  <label>Adresse e-mail</label>
                  <input
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="Adresse e-mail"
                  />
      
                  <label>Mot de passe</label>
                  <input
                    type="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Mot de passe"
                    onKeyDown={e => {
                      if (e.key === 'Enter') connexion()
                    }}
                  />
      
                  {erreur && <p style={{ color: 'red' }}>{erreur}</p>}

<button
  className="bouton-principal"
  onClick={connexion}
  disabled={operation}
>
  Se connecter
</button>
</section>
</main>
</div>
)
}

if (chargement) {
return <p>Chargement de DHOLLANDIA MAROC...</p>
}

if (!profil) {
return (
<div>
<p>{erreur || 'Accès non autorisé.'}</p>
<button onClick={deconnexion}>Déconnexion</button>
</div>
)
}

return (
<div className="application">
<aside className="sidebar">
<Logo />

<nav>
<button
className={page === 'dashboard' ? 'actif' : ''}
onClick={() => changerPage('dashboard')}
>
Tableau de bord
</button>

<button
className={page === 'stock' ? 'actif' : ''}
onClick={() => changerPage('stock')}
>
Stock des hayons
</button>

{peutEntrer && (

<button
className={page === 'ajouter' ? 'actif' : ''}
onClick={() => changerPage('ajouter')}
>
Entrée de stock
</button>
)}

{peutSortir && (
<button
className={page === 'sortie' ? 'actif' : ''}
onClick={() => changerPage('sortie')}
>
Sortie de stock
</button>
)}

{(estAdmin || profil.role === 'sortie') && (
<button
className={page === 'historique' ? 'actif' : ''}
onClick={() => changerPage('historique')}
>
Historique
</button>
)}

{estAdmin && (
  <button
    className={page === 'utilisateurs' ? 'actif' : ''}
    onClick={() => changerPage('utilisateurs')}
  >
    Gestion des utilisateurs
  </button>
)}

<button onClick={deconnexion}>
  Déconnexion
</button>
</nav>

<div className="sidebar-bas">
DHOLLANDIA MAROC
<small>Gestion des hayons</small>
</div>
</aside>

<main className="contenu">
<header className="entete">
<div>
<h1>
{page === 'dashboard' && 'Tableau de bord'}
{page === 'stock' && 'Stock des hayons'}
{page === 'ajouter' && 'Entrée de stock'}
{page === 'sortie' && 'Sortie de stock'}
{page === 'historique' && 'Historique'}
{page === 'utilisateurs' && 'Gestion des utilisateurs'}
</h1>
<p>DHOLLANDIA MAROC · Gestion de stock</p>
</div>


<span className="profil">
            {profil.full_name} · {profil.role}
          </span>
        </header>

        {erreur && (
          <p style={{ color: 'red' }}>
            Erreur Supabase : {erreur}
          </p>
        )}

        {page === 'dashboard' && (
          <>
            <div className="statistiques">
              <div className="carte">
                <span>Hayons en stock</span>
                <strong>{enStock}</strong>
                <small>Disponibles</small>
              </div>

              <div className="carte">
                <span>Références</span>
                <strong>{references}</strong>
                <small>Modèles enregistrés</small>
              </div>

              <div className="carte">
                <span>Hayons sortis</span>
                <strong>{sortis}</strong>
                <small>Hors stock</small>
              </div>

<div className="carte">
  <span>Total enregistré</span>
  <strong>{hayons.length}</strong>
  <small>Numéros de série</small>
</div>
</div>

<section className="panneau">
<h2>Stock par référence</h2>

<div className="tableau">
  <table>
    <thead>
      <tr>
        <th>Référence</th>
        <th>Quantité en stock</th>
      </tr>
    </thead>
    <tbody>
      {[...new Set(
        hayons.map(h => h.reference)
      )].map(ref => (
        <tr key={ref}>
          <td><strong>{ref}</strong></td>
          <td>
            {hayons.filter(h =>
              h.reference === ref &&
              h.statut === 'En stock'
            ).length}
          </td>
        </tr>
      ))}
    </tbody>
  </table>
</div>
</section>
</>
)}

{page === 'stock' && (
<section className="panneau">
<div className="panneau-entete">
<h2>Inventaire des hayons</h2>
<button
  className="bouton-principal"
  onClick={exporterCSV}
  >
    Exporter CSV
  </button>
              </div>
  
              <input
                className="recherche"
                placeholder="Rechercher référence ou série..."
                value={recherche}
                onChange={e => setRecherche(e.target.value)}
              />
  
              <div className="tableau">
                <table>
                  <thead>
                    <tr>
                      <th>Référence</th>
                      <th>Numéro de série</th>
                      <th>Statut</th>
                    </tr>
                  </thead>
  
                  <tbody>
                    {resultats.map(h => (
                      <tr key={h.serie}>
                        <td><strong>{h.reference}</strong></td>
                        <td>{h.serie}</td>
                        <td>
                          <span className={
                            h.statut === 'En stock'
                              ? 'statut-vert'
                              : 'statut-rouge'
                          }>
                            {h.statut}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>


                {resultats.length === 0 && (
                <p>Aucun hayon trouvé.</p>
              )}
            </div>
          </section>
        )}

        {page === 'ajouter' && peutEntrer && (
          <section className="panneau formulaire">
            <h2>Entrées groupées</h2><p>Photographie chaque étiquette, vérifie les informations et ajoute le hayon à la liste.</p>
            <button className="bouton-principal" disabled={operation} onClick={()=>setCameraOuverte(v=>!v)}>📷 Scanner une étiquette</button>
            {cameraOuverte && <ScannerCamera onScan={receptionScan} onFermer={()=>setCameraOuverte(false)} />}
            <label>Référence du hayon</label><input disabled={operation} value={reference} onChange={e=>setReference(e.target.value)} placeholder="DHLM.15" list="references-stock" />
            <datalist id="references-stock">{[...new Set(hayons.map(h=>h.reference))].map(r=><option key={r} value={r}/>)}</datalist>
            <label>Numéro de série en gras</label><input disabled={operation} value={serie} onChange={e=>setSerie(e.target.value)} inputMode="numeric" placeholder="26022214" />
            <button disabled={operation} onClick={ajouterLot}>+ Ajouter à la liste</button>
            <h2>Hayons à enregistrer ({lot.length})</h2>
            <div className="tableau"><table><thead><tr><th>Référence</th><th>Série</th><th>Action</th></tr></thead><tbody>{lot.map(h=><tr key={h.serie}><td>{h.reference}</td><td>{h.serie}</td><td><button disabled={operation} onClick={()=>{if(serie || reference){alert('Termine la saisie en cours.');return} setSerie(h.serie);setReference(h.reference);setLot(old=>old.filter(x=>x.serie!==h.serie))}}>Modifier</button> <button disabled={operation} onClick={()=>setLot(old=>old.filter(x=>x.serie!==h.serie))}>Supprimer</button></td></tr>)}</tbody></table></div>
            <button className="bouton-principal" disabled={operation || !lot.length || cameraOuverte} onClick={enregistrerLot}>{operation?'Enregistrement…':`Enregistrer les ${lot.length} hayons`}</button>
            {bilanLot && <p role="status">{bilanLot}</p>}
          </section>
        )}

        {page === 'sortie' && peutSortir && (
          <section className="panneau formulaire">
          <h2>Enregistrer une sortie</h2>
          <p>
          {profil?.role === 'admin'
  ? 'Numéro de facture facultatif pour les administrateurs.'
  : 'Chaque sortie nécessite un numéro de facture.'}
          </p>

          <label>
  Numéro de facture {profil?.role === 'admin' ? '(facultatif)' : '(obligatoire)'}
</label>
          <input
            placeholder="Exemple : FA2611-0001"
            value={numeroFacture}
            onChange={e =>

              setNumeroFacture(e.target.value)
            }
          />

          <button type="button" className="bouton-principal"
            onClick={() => setCameraOuverte(v => !v)}>
            {cameraOuverte ? 'Fermer le scanner' : '📷 Scanner avec le téléphone'}
          </button>
          {cameraOuverte && (
            <ScannerCamera onScan={receptionScan} onFermer={() => setCameraOuverte(false)} />
          )}

          <label>Numéro de série / Code-barres</label>
          <input
            placeholder="Scanner ici"
            value={serie}
            onChange={e => setSerie(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                executerMouvement(
                  'Sortie', serie, '', numeroFacture
                )
              }
            }}
          />

{seriesSupplementaires.map((numero, index) => (
  <div key={index} style={{ marginTop: 12 }}>
    <label>Numéro de série supplémentaire {index + 2}</label>
    <div style={{ display: 'flex', gap: 8 }}>
      <input
        placeholder="Scanner ou saisir le numéro"
        value={numero}
        onChange={e => {
          setSeriesSupplementaires(anciens =>
            anciens.map((valeur, i) =>
              i === index ? e.target.value : valeur
            )
          )
        }}
      />
      <button
        type="button"
        onClick={() =>
          setSeriesSupplementaires(anciens =>
            anciens.filter((_, i) => i !== index)
          )
        }
      >
        Supprimer
      </button>
    </div>
  </div>
))}

<button
  type="button"
  className="bouton-principal"
  style={{ marginTop: 12, marginBottom: 12 }}
  onClick={() =>
    setSeriesSupplementaires(anciens => [...anciens, ''])
  }
>
  + Ajouter un numéro de série
</button>

          <button
            className="bouton-principal"
            disabled={operation}
            onClick={async () => {
              const numeros = [serie, ...seriesSupplementaires]
                .map(numero => numero.trim())
                .filter(Boolean)
            
              if (numeros.length === 0) {
                alert('Ajoute au moins un numéro de série.')
                return
              }
            
            
            
              if (new Set(numeros).size !== numeros.length) {
                alert('Un numéro de série est présent plusieurs fois.')
                return
              }
            
              try {
                setOperation(true)
              
                const facture = numeroFacture.trim()
              
                // Enregistrer chaque hayon dans Supabase
                for (const num of numeros) {
                  const { error } = await supabase.rpc('mouvement', {
                    p_type: 'Sortie',
                    p_serie: num,
                    p_reference: null,
                    p_numero_facture: facture || null,
                  })
              
                  if (error) {
                    throw new Error(
                      `Erreur pour le hayon ${num} : ${error.message}`
                    )
                  }
                }
              
                await chargerDonnees()
              
                setSerie('')
                setSeriesSupplementaires([])
                setNumeroFacture('')
              
                alert(`${numeros.length} hayon(s) sorti(s) avec succès.`)
              } catch (error: any) {
                alert(error?.message || 'Erreur lors de la sortie.')
              } finally {
                setOperation(false)
              }
            }}
          >
            {operation
              ? 'Enregistrement...'
              : 'Valider la sortie'}
          </button>
        </section>

)}

{page === 'historique' && (estAdmin || profil.role === 'sortie') && (
  <section className="panneau">
    <h2>Historique des mouvements</h2>
<div style={{ marginBottom: 20 }}>
  <label>Rechercher un mouvement</label>
  <input
    type="text"
    placeholder="Référence, numéro de série, BL ou facture..."
    value={rechercheHistorique}
    onChange={(e) => {
      setRechercheHistorique(e.target.value)
      setPageHistorique(1)
    }}
  />

  <label>Type de mouvement</label>
  <select
    value={filtreType}
    onChange={(e) => {
      setFiltreType(e.target.value)
      setPageHistorique(1)
    }}
  >
    <option value="">Tous les mouvements</option>
    <option value="Entrée">Entrées</option>
    <option value="Sortie">Sorties</option>
  </select>

  <label>Date de début</label>
  <input
    type="date"
    value={dateDebut}
    onChange={(e) => {
      setDateDebut(e.target.value)
      setPageHistorique(1)
    }}
  />

  <label>Date de fin</label>
  <input
    type="date"
    value={dateFin}
    onChange={(e) => {
      setDateFin(e.target.value)
      setPageHistorique(1)
    }}
  />

  <button
    className="bouton-principal"
    onClick={() => {
      setRechercheHistorique('')
      setFiltreType('')
      setDateDebut('')
      setDateFin('')
      setPageHistorique(1)
    }}
  >
    Réinitialiser les filtres
  </button>

  <p>
    <strong>{totalMouvements} mouvement(s) trouvé(s)</strong>
  </p>
</div>
    <div className="tableau">
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Type</th>
            <th>Référence</th>
            <th>Numéro de série</th>
            <th>Facture</th>
<th>Statut du mouvement</th>
<th>Motif d'annulation</th>
<th>Date d'annulation</th>
<th>Action</th>
          </tr>
        </thead>

        <tbody>
          {mouvements.map(m => (
            <tr key={m.id}>
              <td>

              {new Date(
                  m.created_at
                ).toLocaleString('fr-FR')}
              </td>
              <td>{m.type}</td>
              <td>{m.reference}</td>
              <td>{m.serie}</td>
              <td>
  {m.numero_facture || '-'}

  {m.type === 'Sortie' && !m.annule_le && (estAdmin || profil.role === 'sortie') && (
    <button
      type="button"
      style={{ marginLeft: 12 }}
      
onClick={async () => {
  const nouvelleFacture = window.prompt(
    'Nouveau numéro de facture :',
    m.numero_facture || ''
  )

  if (nouvelleFacture === null) return

  const facture = nouvelleFacture.trim()

  if (!facture) {
    alert('Le numéro de facture ne peut pas être vide.')
    return
  }

  if (!window.confirm(
    `Confirmer la modification de la facture pour le hayon ${m.serie} ?`
  )) return

  try {
    const { error } = await supabase.rpc(
      'modifier_facture_historique',
      {
        p_mouvement_id: m.id,
        p_nouvelle_facture: facture
      }
    )

    if (error) throw error

    await chargerDonnees()

    alert('Numéro de facture modifié avec succès.')
  } catch (error: any) {
    alert(
      'Erreur lors de la modification : ' +
      (error?.message || 'Erreur inconnue')
    )
  }
}}

    >
      Modifier
    </button>
  )}
</td>
<td>
  {m.annule_le ? (
    <strong style={{ color: '#dc2626' }}>
      Annulé
    </strong>
  ) : (
    <span style={{ color: '#15803d' }}>
      Validé
    </span>
  )}
</td>

<td>
  {m.motif_annulation || '-'}
</td>

<td>
  {m.annule_le
    ? new Date(m.annule_le).toLocaleString('fr-FR')
    : '-'}
</td>
<td>
  {estAdmin && !m.annule_le &&
    (m.type === 'Entrée' || m.type === 'Sortie') && (
    <button
      type="button"
      style={{
        backgroundColor: '#dc2626',
        color: 'white',
        border: 'none',
        borderRadius: 6,
        padding: '8px 12px',
        cursor: 'pointer'
      }}
      onClick={async () => {
        const motif = window.prompt(
          `Motif d'annulation du mouvement ${m.type} pour le hayon ${m.serie} :`
        )

        if (motif === null) return

        if (!motif.trim()) {
          alert("Le motif d'annulation est obligatoire.")
          return
        }

        if (!window.confirm(
          `Confirmer l'annulation du mouvement pour le hayon ${m.serie} ?`
        )) return

        const { error } = await supabase.rpc(
          'annuler_mouvement',
          {
            p_mouvement_id: m.id,
            p_motif: motif.trim()
          }
        )

        if (error) {
          alert("Erreur : " + error.message)
          return
        }

        await chargerDonnees()
        alert('Mouvement annulé avec succès.')
      }}
    >
      Annuler
    </button>
  )}
</td>
            </tr>
          ))}
        </tbody>
      </table>


      {mouvements.length === 0 && (
  <p>Aucun mouvement enregistré.</p>
)}
            </div><div style={{
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 15,
  marginTop: 20,
  flexWrap: 'wrap'
}}>
  <button
    className="bouton-principal"
    disabled={pageHistorique <= 1}
    onClick={() => setPageHistorique(p => p - 1)}
  >
    Précédent
  </button>

  <strong>
    Page {pageHistorique} sur{' '}
    {Math.max(1, Math.ceil(totalMouvements / mouvementsParPage))}
  </strong>

  <button
    className="bouton-principal"
    disabled={
      pageHistorique >=
      Math.ceil(totalMouvements / mouvementsParPage)
    }
    onClick={() => setPageHistorique(p => p + 1)}
  >
    Suivant
  </button>
</div>
            <h2 style={{ marginTop: 30 }}>
  Historique des modifications de factures
</h2>

<div className="tableau">
  <table>
    <thead>
      <tr>
        <th>Date de modification</th>
        <th>Référence</th>
        <th>Numéro de série</th>
        <th>Ancien BL / Facture</th>
        <th>Nouvelle facture</th>
        <th>Modifié par</th>
      </tr>
    </thead>

    <tbody>
      {modificationsFactures.map(m => (
        <tr key={m.id}>
          <td>
            {new Date(m.date_modification).toLocaleString('fr-FR')}
          </td>
          <td>{m.reference}</td>
          <td>{m.serie}</td>
          <td>{m.ancienne_facture || '-'}</td>
          <td>{m.nouvelle_facture || '-'}</td>
          <td><strong>{m.nom_utilisateur}</strong></td>
        </tr>
      ))}
    </tbody>
  </table>

  {modificationsFactures.length === 0 && (
    <p>Aucune modification enregistrée.</p>
  )}
</div>
          </section>
              )}

              {page === 'utilisateurs' && estAdmin && (
                <section className="panneau">
                  <h2>Gestion des utilisateurs</h2>
        
                  <p>Modifier le mot de passe d'un utilisateur</p>
        
                  <label>Utilisateur</label>
                  <select
                    value={utilisateurMotDePasse}
                    onChange={e => setUtilisateurMotDePasse(e.target.value)}
                  >
                    <option value="atelier@dhollandia.ma">
                      Mohammed - Entrée de stock
                    </option>
                    <option value="facturation@dhollandia.ma">
                      Hanane - Sortie de stock
                    </option>
                    <option value="b.oualhaji@deh.ma">
                      Bilal - Administrateur
                    </option>
                  </select>
        
                  <label>Nouveau mot de passe</label>
                  <input
                    type="password"
                    value={nouveauMotDePasse}
                    onChange={e => setNouveauMotDePasse(e.target.value)}
                    placeholder="Minimum 12 caractères"
                  />
        
                  <button
                    type="button"
                    disabled={operation}
                    onClick={modifierMotDePasse}
                  >
                    {operation
                      ? 'Modification en cours...'
                      : 'Modifier le mot de passe'}
                  </button>
                </section>
              )}
        
            </main>
          </div>
        )
        }
        
        export default App


  
      