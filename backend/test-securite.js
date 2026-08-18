process.env.SUPABASE_URL='https://exemple.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY='cle-factice';
process.env.JWT_SECRET='secret-de-test';
process.env.PORT='4599';
const jwt=require('jsonwebtoken');
const app=require('./src/index.js');

const jetonCommercant = jwt.sign({id:'commercant-A',email:'a@x.fr'},'secret-de-test',{expiresIn:'1h'});
const jetonAdmin      = jwt.sign({email:'admin@x.fr',role:'admin'},'secret-de-test',{expiresIn:'1h'});

const B='http://127.0.0.1:4599';
async function essai(nom, chemin, entetes, attendu){
  const r=await fetch(B+chemin,{headers:entetes||{}});
  const ok = attendu.includes(r.status);
  console.log(`${ok?'✅':'❌'} ${nom.padEnd(52)} ${r.status} (attendu ${attendu.join('/')})`);
  return ok;
}
setTimeout(async()=>{
  let ko=0;
  console.log('\n── Accès sans authentification (doit être refusé) ──');
  ko+=!await essai('Liste des commerçants','/api/commercants',null,[401]);
  ko+=!await essai('Fiche d\'un commerçant','/api/commercants/commercant-B',null,[401]);
  ko+=!await essai('Chiffre d\'affaires (MRR)','/api/analytics/mrr',null,[401]);
  ko+=!await essai('Taux de résiliation','/api/analytics/churn',null,[401]);
  ko+=!await essai('Classement des commerçants','/api/analytics/top-commercants',null,[401]);
  ko+=!await essai('Diagnostic Apple Wallet','/api/wallet/diag/abc',null,[401]);
  ko+=!await essai('Diagnostic des variables serveur','/api/health/diagnostics',null,[401]);
  ko+=!await essai('Adresses d\'installation','/api/health/urls',null,[401]);

  console.log('\n── Élévation de privilège (doit être refusé) ──');
  ko+=!await essai('Commerçant → analytics admin','/api/analytics/mrr',{Authorization:'Bearer '+jetonCommercant},[403]);
  ko+=!await essai('Commerçant → fiche d\'un autre','/api/commercants/commercant-B',{Authorization:'Bearer '+jetonCommercant},[403]);
  ko+=!await essai('Commerçant → console admin','/api/admin/stats',{Authorization:'Bearer '+jetonCommercant},[401]);

  console.log('\n── Accès légitimes (ne doivent pas être bloqués) ──');
  ko+=!await essai('Recherche publique de commerces','/api/commercants/search?q=a',null,[200,500]);
  ko+=!await essai('Santé du service','/api/health',null,[200,500,503]);
  ko+=!await essai('Commerçant → sa propre fiche','/api/commercants/commercant-A',{Authorization:'Bearer '+jetonCommercant},[200,404,500]);
  ko+=!await essai('Admin → analytics','/api/analytics/mrr',{Authorization:'Bearer '+jetonAdmin},[200,500]);

  console.log('\n── Webhook Whop sans signature (doit être refusé) ──');
  const w=await fetch(B+'/api/webhooks/whop',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'membership.went_valid',data:{id:'faux'}})});
  const okW=[401,503].includes(w.status);
  console.log(`${okW?'✅':'❌'} ${'Faux « abonnement activé »'.padEnd(52)} ${w.status} (attendu 401/503)`);
  ko+=!okW;

  console.log('\n'+(ko===0?'Tous les contrôles passent.':ko+' contrôle(s) en échec.'));
  process.exit(ko===0?0:1);
}, 800);
